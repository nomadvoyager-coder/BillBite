import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Plus,
  Search,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '@/api/client';
import { AppHeader } from '@/components/AppHeader';
import { useAuth } from '@/state/AuthContext';
import type { FriendRequest, Group, Outing, User } from '@/types/contract';

export function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [groups, setGroups] = useState<Group[]>([]);
  const [activeOutings, setActiveOutings] = useState<Array<{ group: Group; outing: Outing }>>([]);
  const [friends, setFriends] = useState<User[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Friend search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<User[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [friendNotice, setFriendNotice] = useState<string | null>(null);

  // Create group modal state
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedFriendIds, setSelectedFriendIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const [grpList, friendList, reqList] = await Promise.all([
        api.getGroups(),
        api.getFriends(),
        api.getFriendRequests(),
      ]);
      setGroups(grpList);
      setFriends(friendList);
      setRequests(reqList);

      // Load active/unresolved outings across user's groups for quick jump-in & pending bills
      const outingsByGroup = await Promise.all(
        grpList.map(async (group) => {
          try {
            const outs = await api.getGroupOutings(group.id);
            const open = outs.find(
              (o) =>
                o.status === 'lobby' ||
                o.status === 'playing' ||
                o.status === 'awaiting_payment'
            );
            return open ? { group, outing: open } : null;
          } catch {
            return null;
          }
        })
      );
      setActiveOutings(
        outingsByGroup.filter((item): item is { group: Group; outing: Outing } => item !== null)
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function handleUserSearch(e: FormEvent) {
    e.preventDefault();
    setFriendNotice(null);
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    setSearchingUsers(true);
    try {
      const results = await api.searchUsers(q);
      setSearchResults(results);
    } catch (err) {
      setFriendNotice(err instanceof ApiError ? err.message : 'Search failed.');
    } finally {
      setSearchingUsers(false);
    }
  }

  async function handleSendRequest(recipientId: string) {
    setFriendNotice(null);
    try {
      await api.sendFriendRequest(recipientId);
      setFriendNotice('Friend request sent.');
      await loadDashboard();
    } catch (err) {
      setFriendNotice(err instanceof ApiError ? err.message : 'Could not send request.');
    }
  }

  async function handleRespondRequest(requestId: string, action: 'accept' | 'decline') {
    setFriendNotice(null);
    try {
      await api.respondFriendRequest(requestId, action);
      await loadDashboard();
    } catch (err) {
      setFriendNotice(err instanceof ApiError ? err.message : 'Could not update request.');
    }
  }

  async function handleRemoveFriend(friendId: string) {
    setFriendNotice(null);
    try {
      await api.removeFriend(friendId);
      await loadDashboard();
    } catch (err) {
      setFriendNotice(err instanceof ApiError ? err.message : 'Could not remove friend.');
    }
  }

  function toggleFriendSelection(id: string) {
    setSelectedFriendIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev; // Max 6 total members including creator
      return [...prev, id];
    });
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (selectedFriendIds.length < 1) {
      setError('Select at least 1 friend to form a group.');
      return;
    }
    setCreatingGroup(true);
    setError(null);
    try {
      const created = await api.createGroup({
        name: groupName.trim() || undefined,
        member_ids: selectedFriendIds,
      });
      setShowGroupModal(false);
      setGroupName('');
      setSelectedFriendIds([]);
      navigate(`/groups/${created.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create group.');
    } finally {
      setCreatingGroup(false);
    }
  }

  const friendIds = new Set(friends.map((f) => f.id));
  const incomingRequests = requests.filter(
    (r) => r.recipient.id === user?.id && r.status === 'pending'
  );
  const outgoingRequests = requests.filter(
    (r) => r.sender.id === user?.id && r.status === 'pending'
  );

  return (
    <div className="min-h-screen flex flex-col">
      <AppHeader />

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8 space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 flex items-center justify-between gap-3"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="font-semibold underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Active / Pending Bills & Outings */}
        {activeOutings.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#8C6239]">
              Active Outings & Pending Bills
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {activeOutings.map(({ group, outing }) => {
                const isAwaitingPayment = outing.status === 'awaiting_payment';
                const isMyBill = outing.payer_id === user?.id;
                const payerUser = outing.participants.find(
                  (p) => p.user.id === outing.payer_id
                )?.user;

                return (
                  <Link
                    key={outing.id}
                    to={`/outings/${outing.id}`}
                    className={`rounded-2xl border p-4 flex items-center justify-between gap-4 transition-colors ${
                      isAwaitingPayment
                        ? 'border-amber-300 bg-amber-50/90 hover:bg-amber-100/70'
                        : 'border-[#E2C29E] bg-[#FFF8EE] hover:bg-[#FDF0DC]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#2B1D14] px-2.5 py-0.5 text-[11px] font-semibold text-white uppercase">
                          {outing.status.replace('_', ' ')}
                        </span>
                        <span className="text-xs font-medium text-[#7D5E47]">
                          {group.name || group.members.map((m) => m.display_name).join(', ')}
                        </span>
                      </div>
                      <p className="mt-1.5 font-semibold text-[#2B1D14] truncate">
                        Treat: <span className="capitalize">{outing.treat}</span>
                      </p>
                      <p className="text-xs text-[#6E503B]">
                        {isAwaitingPayment
                          ? isMyBill
                            ? 'Action needed: confirm your bill payment in INR'
                            : `Waiting for ${payerUser?.display_name ?? 'payer'} to confirm payment`
                          : outing.status === 'playing'
                            ? 'Match in progress — rejoin table'
                            : 'Waiting in lobby for approvals & ready'}
                      </p>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-[#B8541A]" />
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-12 items-start">
          {/* Groups column */}
          <section className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold text-[#2B1D14]">Your Groups</h1>
                <p className="text-sm text-[#7D5E47]">
                  Open a group to start an outing or view past payments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGroupModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] text-white font-semibold px-4 py-2 text-sm shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                New Group
              </button>
            </div>

            {loading ? (
              <div className="rounded-2xl border border-[#E5D3B8] bg-white p-8 text-center text-sm text-[#7D5E47]">
                Loading your groups...
              </div>
            ) : groups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D7BFA0] bg-[#FFFDF9] p-8 text-center space-y-2">
                <Users className="h-8 w-8 mx-auto text-[#B99672]" />
                <p className="font-semibold text-[#2B1D14]">No groups yet</p>
                <p className="text-sm text-[#7D5E47]">
                  Add friends first, then create a group of 2–6 people to play BillBite.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {groups.map((group) => (
                  <Link
                    key={group.id}
                    to={`/groups/${group.id}`}
                    className="block rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] hover:border-[#D96B27] hover:shadow-sm p-4 sm:p-5 transition-all"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-display text-lg font-bold text-[#2B1D14] truncate">
                          {group.name || group.members.map((m) => m.display_name).join(' · ')}
                        </h3>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {group.members.map((m) => (
                            <span
                              key={m.id}
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                                m.id === user?.id
                                  ? 'bg-[#D96B27]/15 text-[#9B410D]'
                                  : 'bg-[#F3E9DA] text-[#5B4230]'
                              }`}
                            >
                              {m.display_name}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B8541A]">
                          Open <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                        {group.previous_payer && (
                          <div className="mt-2 text-xs text-[#7D5E47]">
                            Last paid:{' '}
                            <span className="font-semibold text-[#2B1D14]">
                              {group.previous_payer.display_name}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Friends column */}
          <section className="lg:col-span-5 space-y-4">
            <div>
              <h2 className="text-xl font-bold text-[#2B1D14]">Friends & Invites</h2>
              <p className="text-sm text-[#7D5E47]">
                Only accepted friends can be added when creating a group.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-4 space-y-4">
              <form onSubmit={handleUserSearch} className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-[#9B7F66] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search username..."
                    className="w-full rounded-xl border border-[#DEC9AC] bg-white pl-9 pr-3 py-2 text-sm text-[#2B1D14] placeholder:text-[#B49A83] focus:border-[#D96B27] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingUsers}
                  className="rounded-xl bg-[#2B1D14] hover:bg-[#432F22] text-white text-sm font-semibold px-3.5 py-2 cursor-pointer"
                >
                  Find
                </button>
              </form>

              {friendNotice && (
                <div className="rounded-xl bg-[#FAF1E4] border border-[#E5D3B8] px-3 py-2 text-xs text-[#4A3222] flex items-center gap-2">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#D96B27]" />
                  <span>{friendNotice}</span>
                </div>
              )}

              {searchResults.length > 0 && (
                <div className="space-y-2 border-t border-[#EFE3D0] pt-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#7D5E47]">
                    Search Results
                  </div>
                  {searchResults.map((candidate) => {
                    const alreadyFriend = friendIds.has(candidate.id);
                    const pendingOutgoing = outgoingRequests.some(
                      (r) => r.recipient.id === candidate.id
                    );
                    return (
                      <div
                        key={candidate.id}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF5EC] px-3 py-2"
                      >
                        <div>
                          <div className="text-sm font-semibold text-[#2B1D14]">
                            {candidate.display_name}
                          </div>
                          <div className="text-xs text-[#7D5E47]">@{candidate.username}</div>
                        </div>
                        {alreadyFriend ? (
                          <span className="text-xs font-semibold text-emerald-700">Friend</span>
                        ) : pendingOutgoing ? (
                          <span className="text-xs font-medium text-[#7D5E47]">Sent</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleSendRequest(candidate.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#D96B27] hover:bg-[#C15B1D] text-white text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            Add
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {incomingRequests.length > 0 && (
                <div className="space-y-2 border-t border-[#EFE3D0] pt-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#B8541A]">
                    Incoming Requests ({incomingRequests.length})
                  </div>
                  {incomingRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#2B1D14]">
                          {req.sender.display_name}
                        </div>
                        <div className="text-xs text-[#7D5E47]">@{req.sender.username}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRespondRequest(req.id, 'accept')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-2.5 py-1.5 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRespondRequest(req.id, 'decline')}
                          className="inline-flex items-center rounded-lg border border-[#DEC9AC] bg-white hover:bg-red-50 text-[#6E503B] text-xs font-semibold px-2 py-1.5 cursor-pointer"
                          aria-label="Decline request"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-2 border-t border-[#EFE3D0] pt-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#7D5E47]">
                  Accepted Friends ({friends.length})
                </div>
                {friends.length === 0 ? (
                  <p className="text-xs text-[#7D5E47]">
                    No friends added yet. Search by username above to invite friends.
                  </p>
                ) : (
                  <div className="divide-y divide-[#F2E7D6]">
                    {friends.map((friend) => (
                      <div
                        key={friend.id}
                        className="py-2 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-sm font-medium text-[#2B1D14]">
                            {friend.display_name}
                          </div>
                          <div className="text-xs text-[#7D5E47]">@{friend.username}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveFriend(friend.id)}
                          title="Remove friend"
                          className="rounded-lg p-1.5 text-[#8A6D57] hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* Create Group Modal */}
      {showGroupModal && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#E5D3B8] bg-[#FFFDF9] p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-[#2B1D14]">Create Group</h3>
              <button
                type="button"
                onClick={() => setShowGroupModal(false)}
                className="rounded-lg p-1 text-[#7D5E47] hover:bg-[#FAF1E4] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-[#7D5E47]">
              If a group with this exact member set already exists, BillBite opens it automatically
              to keep history together.
            </p>

            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#4A3222] mb-1">
                  Group Name (optional)
                </label>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  maxLength={60}
                  placeholder="e.g. Evening Chai Squad"
                  className="w-full rounded-xl border border-[#DEC9AC] bg-white px-3.5 py-2 text-sm focus:border-[#D96B27] focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-sm font-medium text-[#4A3222]">
                    Select Friends (1–5)
                  </span>
                  <span className="text-xs text-[#7D5E47]">
                    {selectedFriendIds.length + 1}/6 total
                  </span>
                </div>
                {friends.length === 0 ? (
                  <p className="text-xs text-red-700 bg-red-50 rounded-xl p-3">
                    Add at least one accepted friend before creating a group.
                  </p>
                ) : (
                  <div className="max-h-52 overflow-y-auto space-y-1.5 rounded-xl border border-[#EFE3D0] p-2 bg-[#FAF5EC]">
                    {friends.map((friend) => {
                      const checked = selectedFriendIds.includes(friend.id);
                      return (
                        <label
                          key={friend.id}
                          className={`flex items-center justify-between rounded-lg px-3 py-2 cursor-pointer transition-colors ${
                            checked ? 'bg-[#D96B27]/15' : 'bg-white hover:bg-[#FFF9F0]'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-medium text-[#2B1D14]">
                              {friend.display_name}
                            </div>
                            <div className="text-xs text-[#7D5E47]">@{friend.username}</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFriendSelection(friend.id)}
                            className="h-4 w-4 accent-[#D96B27]"
                          />
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowGroupModal(false)}
                  className="rounded-xl border border-[#DEC9AC] px-4 py-2 text-sm font-semibold text-[#4A3222] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup || selectedFriendIds.length < 1}
                  className="rounded-xl bg-[#D96B27] hover:bg-[#C15B1D] disabled:opacity-50 text-white px-4 py-2 text-sm font-semibold cursor-pointer"
                >
                  {creatingGroup ? 'Opening...' : 'Open Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
