import { refreshAccessToken, tokenStorage } from '@/api/client';
import { getWsBaseUrl, IS_MOCK_MODE } from '@/config/env';
import type { ClientWsMessage, ServerWsMessage } from '@/types/contract';

export type WsConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'forbidden';

export interface OutingSocketCallbacks {
  onMessage: (msg: ServerWsMessage) => void;
  onStatusChange: (status: WsConnectionStatus, reason?: string) => void;
}

export class OutingSocketClient {
  private readonly outingId: string;
  private readonly callbacks: OutingSocketCallbacks;
  private ws: WebSocket | null = null;
  private mockHandle: { send: (msg: ClientWsMessage) => void; close: () => void } | null = null;
  private closedByClient = false;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private lastPongAt = 0;

  constructor(outingId: string, callbacks: OutingSocketCallbacks) {
    this.outingId = outingId;
    this.callbacks = callbacks;
  }

  connect(): void {
    this.closedByClient = false;
    void this.openSocket(false);
  }

  disconnect(): void {
    this.closedByClient = true;
    this.clearTimers();
    if (this.mockHandle) {
      this.mockHandle.close();
      this.mockHandle = null;
    }
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      this.ws.close(1000, 'client_disconnect');
      this.ws = null;
    }
    this.callbacks.onStatusChange('disconnected');
  }

  send(message: Exclude<ClientWsMessage, { type: 'auth' }>): boolean {
    if (this.mockHandle) {
      this.mockHandle.send(message);
      return true;
    }
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    this.ws.send(JSON.stringify(message));
    return true;
  }

  private async openSocket(isReconnect: boolean): Promise<void> {
    if (this.closedByClient) return;

    this.callbacks.onStatusChange(isReconnect ? 'reconnecting' : 'connecting');

    if (IS_MOCK_MODE) {
      const { createMockOutingSocket } = await import('@/mocks/mockBackend');
      if (this.closedByClient) return;
      this.mockHandle = createMockOutingSocket(this.outingId, {
        onOpen: () => {
          this.reconnectAttempt = 0;
          this.callbacks.onStatusChange('connected');
        },
        onMessage: (msg) => this.callbacks.onMessage(msg),
        onClose: (code, reason) => {
          if (this.closedByClient) return;
          if (code === 4403) {
            this.callbacks.onStatusChange('forbidden', reason || 'Access denied');
            return;
          }
          this.scheduleReconnect(code === 4401);
        },
      });
      return;
    }

    let token = tokenStorage.getAccess();
    if (!token) {
      token = await refreshAccessToken();
    }
    if (!token) {
      this.callbacks.onStatusChange('forbidden', 'Authentication required');
      return;
    }

    const url = `${getWsBaseUrl()}/ws/outings/${this.outingId}/`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.closedByClient) {
        ws.close(1000);
        return;
      }
      const access = tokenStorage.getAccess() ?? token ?? '';
      ws.send(JSON.stringify({ type: 'auth', data: { access } }));
      this.reconnectAttempt = 0;
      this.lastPongAt = Date.now();
      this.callbacks.onStatusChange('connected');
      this.startHeartbeat();
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as ServerWsMessage;
        if (parsed.type === 'pong') {
          this.lastPongAt = Date.now();
          return;
        }
        this.callbacks.onMessage(parsed);
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      // Close handler manages reconnect
    };

    ws.onclose = (event) => {
      this.clearTimers();
      this.ws = null;
      if (this.closedByClient) return;
      if (event.code === 4403) {
        this.callbacks.onStatusChange('forbidden', event.reason || 'Not allowed in this outing');
        return;
      }
      this.scheduleReconnect(event.code === 4401);
    };
  }

  private startHeartbeat(): void {
    this.clearHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - this.lastPongAt > 12000) {
        this.ws.close(4000, 'heartbeat_timeout');
        return;
      }
      this.ws.send(JSON.stringify({ type: 'ping', data: {} }));
    }, 5000);
  }

  private scheduleReconnect(needsTokenRefresh: boolean): void {
    if (this.closedByClient || this.reconnectTimer !== null) return;
    this.callbacks.onStatusChange('reconnecting');
    const delayMs = Math.min(500 * Math.pow(2, this.reconnectAttempt), 4000);
    this.reconnectAttempt += 1;

    this.reconnectTimer = window.setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.closedByClient) return;
      if (needsTokenRefresh) {
        await refreshAccessToken();
      }
      void this.openSocket(true);
    }, delayMs);
  }

  private clearHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
