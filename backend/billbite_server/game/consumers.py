import asyncio, math, random, time
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from channels.db import database_sync_to_async
from django.db import transaction
from django.contrib.auth import get_user_model
from django.utils.timezone import now
from rest_framework_simplejwt.tokens import AccessToken
from .models import Outing, OutingParticipant, Match
from .manifest import MAP, POINTS, collides
from .challenge import create_challenge

User = get_user_model()
GAMES = {}
LOCKS = {}
ONLINE = {}
ONLINE_CHANNELS = {}

class OutingConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.authed = False
        self.outing_id = self.scope["url_route"]["kwargs"]["outing_id"]
        await self.accept()
        self.auth_timeout = asyncio.create_task(self.reject_if_unauthenticated())

    async def reject_if_unauthenticated(self):
        await asyncio.sleep(5)
        if not self.authed: await self.close(code=4401)

    @database_sync_to_async
    def lookup_auth(self, token):
        try:
            claims=AccessToken(token)
            user = User.objects.get(pk=claims["user_id"], is_active=True)
            outing = Outing.objects.select_related("match").get(pk=self.outing_id)
            if not outing.outingparticipant_set.filter(user=user).exists(): return None, None, None
            return user, outing, int(claims["exp"])
        except Exception: return None, None, None

    async def receive_json(self, message, **kwargs):
        if not isinstance(message, dict) or not isinstance(message.get("data", {}), dict): return await self.error("INVALID_INPUT", "Invalid message envelope.")
        typ, data = message.get("type"), message.get("data", {})
        if not self.authed:
            if typ != "auth" or not isinstance(data.get("access"), str): return await self.close(code=4401)
            self.user, self.outing, expires_at = await self.lookup_auth(data["access"])
            if not self.user: return await self.close(code=4403)
            self.authed = True; self.auth_timeout.cancel(); self.uid = str(self.user.id)
            self.expiry_task=asyncio.create_task(self.close_when_expired(expires_at))
            self.group = "outing_" + str(self.outing_id)
            await self.channel_layer.group_add(self.group, self.channel_name)
            ONLINE.setdefault(str(self.outing_id), set()).add(self.uid)
            ONLINE_CHANNELS[(str(self.outing_id),self.uid)]=self.channel_name
            self.game = GAMES.get(str(self.outing.match_id)) if self.outing.match_id else None
            if self.game and self.uid in self.game["players"]:
                self.game["players"][self.uid]["connected"] = True
                self.game["players"][self.uid]["connection_channel"] = self.channel_name
                self.game["players"][self.uid]["last_heartbeat"] = time.monotonic()
                self.game["players"][self.uid]["deadline"] = None
            await self.lobby_state() if self.outing.status == "lobby" else self.snapshot()
            if self.game: await self.private_state()
            return
        if typ == "ping":
            if self.game and self.uid in self.game["players"]:self.game["players"][self.uid]["last_heartbeat"]=time.monotonic()
            return await self.send_json({"type":"pong","data":{}})
        if typ in ("approve", "ready"): return await self.lobby_action(typ, data)
        if typ == "start": return await self.start(data)
        if typ == "retry": return await self.retry(data)
        if typ == "cancel": return await self.cancel_action(data)
        if not self.game: return await self.error("INVALID_STATE", "There is no active match.")
        if data.get("match_id") != str(self.game["match_id"]): return await self.error("STALE_MATCH", "Match id is stale.")
        p = self.game["players"].get(self.uid)
        if not p or p["exempt"] or p["safe"]: return await self.error("FORBIDDEN", "Spectators cannot interact.")
        if typ == "search": return await self.begin_search(p, data)
        lock = LOCKS[str(self.game["match_id"])]
        async with lock:
            if typ == "move": await self.move(p, data)
            elif typ == "clue_answer": await self.answer(p, data)
            elif typ == "npc_interact": await self.npc(p)
            else: await self.error("INVALID_INPUT", "Unknown action.")

    async def close_when_expired(self,expires_at):
        await asyncio.sleep(max(0,expires_at-time.time()))
        if self.authed:await self.close(code=4401)

    async def lobby_state(self):
        from .views import outing_row
        self.outing = await database_sync_to_async(Outing.objects.select_related("match").get)(pk=self.outing_id)
        row = await database_sync_to_async(outing_row)(self.outing)
        ids = sorted(ONLINE.get(str(self.outing_id), set()))
        await self.send_json({"type":"lobby_state","data":{"outing":row,"online_user_ids":ids,"match_status":self.outing.match.status if self.outing.match else "LOBBY"}})

    async def online_users(self):
        for game in GAMES.values():
            if game["outing_id"] == str(self.outing_id):
                for uid,p in game["players"].items():
                    if p["connected"]: yield uid

    @database_sync_to_async
    def change_lobby(self, typ, data):
        row = OutingParticipant.objects.get(outing=self.outing, user=self.user)
        if typ == "approve":
            row.approved = bool(data.get("approved")); row.ready = False if not row.approved else row.ready
        else:
            if not row.approved: return False
            row.ready = bool(data.get("ready"))
        row.save(); return True

    async def lobby_action(self, typ, data):
        self.outing = await database_sync_to_async(Outing.objects.select_related("match").get)(pk=self.outing_id)
        if data.get("config_version") != self.outing.config_version: return await self.error("STALE_CONFIG", "Configuration changed.")
        await self.change_lobby(typ, data)
        await self.channel_layer.group_send(self.group, {"type":"lobby_broadcast"})

    async def lobby_broadcast(self, event):
        await self.lobby_state()

    @database_sync_to_async
    @transaction.atomic
    def start_data(self):
        o = Outing.objects.select_for_update(of=("self",)).select_related("match").get(pk=self.outing_id)
        rows = list(o.outingparticipant_set.select_related("user"))
        return o, rows

    async def start(self, data):
        if self.user.id != self.outing.host_id: return await self.error("FORBIDDEN", "Host only.")
        outing, rows = await self.start_data()
        self.outing=outing
        if data.get("config_version") != outing.config_version: return await self.error("STALE_CONFIG", "Configuration changed.")
        eligible = [r for r in rows if not r.exempt]
        if not 2 <= len(eligible) <= 6 or not all(r.approved and r.ready for r in rows): return await self.error("NOT_READY", "All attendees must approve and be ready.")
        if not {str(r.user_id) for r in rows}.issubset(ONLINE.get(str(self.outing_id), set())): return await self.error("NOT_READY", "All attendees must be online.")
        if not await self.begin_preparing():return await self.error("INVALID_STATE","Match has already started preparing.")
        mid = str(outing.match_id)
        ingredients, source = await create_challenge(outing.treat, len(eligible), outing.mode)
        spawns = MAP["spawns"][:]; random.shuffle(spawns); players = {}
        for i, row in enumerate(rows):
            pos = spawns[i]
            players[str(row.user_id)] = {"user":row.user,"x":pos["x"],"y":pos["y"],"safe":row.exempt,"exempt":row.exempt,"connected":False,"connection_channel":None,"last_heartbeat":time.monotonic(),"seq":-1,"searching":None,"unlocked":set(),"issued":set(),"deadline":None}
        game = {"match_id":mid,"outing_id":str(outing.id),"status":"COUNTDOWN","mode":outing.mode,"treat":outing.treat,"started":time.monotonic()+3,"ends":time.monotonic()+93,"players":players,"ingredients":{x["id"]:x for x in ingredients},"claimed":{},"source":source,"hint_level":0,"next_hint":time.monotonic()+28,"remaining":90000}
        GAMES[mid] = self.game = game; LOCKS[mid] = asyncio.Lock()
        await self.set_status("COUNTDOWN", source)
        await self.broadcast_snapshot(); asyncio.create_task(self.tick())

    @database_sync_to_async
    @transaction.atomic
    def retry_db(self, old_id):
        o=Outing.objects.select_for_update().get(pk=self.outing_id);old=Match.objects.get(pk=old_id,outing=o)
        if old.status!="CANCELED" or o.status!="lobby":return None
        attempt=(o.matches.order_by("-attempt").values_list("attempt",flat=True).first() or 0)+1
        m=Match.objects.create(outing=o,attempt=attempt);o.match=m;o.save(update_fields=["match"])
        o.outingparticipant_set.update(approved=False,ready=False);return str(m.id)

    @database_sync_to_async
    @transaction.atomic
    def begin_preparing(self):
        m=Match.objects.select_for_update().get(pk=self.outing.match_id)
        if m.status!="LOBBY":return False
        m.status="PREPARING";m.save(update_fields=["status"]);return True

    async def retry(self,data):
        if self.user.id!=self.outing.host_id:return await self.error("FORBIDDEN","Host only.")
        if data.get("match_id")!=str(self.outing.match_id):return await self.error("STALE_MATCH","Match id is stale.")
        if not await self.retry_db(data["match_id"]):return await self.error("INVALID_STATE","Only a canceled match in an open outing can be retried.")
        self.outing=await database_sync_to_async(Outing.objects.select_related("match").get)(pk=self.outing_id)
        await self.channel_layer.group_send(self.group,{"type":"lobby_broadcast"})

    @database_sync_to_async
    @transaction.atomic
    def abandon_db(self,mid):
        o=Outing.objects.select_for_update().get(pk=self.outing_id);m=Match.objects.get(pk=mid,outing=o)
        if m.status not in ("LOBBY","CANCELED"):return False
        m.status="CANCELED";m.save(update_fields=["status"]);o.status="canceled";o.save(update_fields=["status"]);return True

    async def cancel_action(self,data):
        if self.user.id!=self.outing.host_id:return await self.error("FORBIDDEN","Host only.")
        if data.get("match_id")!=str(self.outing.match_id):return await self.error("STALE_MATCH","Match id is stale.")
        if not await self.abandon_db(data["match_id"]):return await self.error("INVALID_STATE","A running result cannot be abandoned.")
        await self.channel_layer.group_send(self.group,{"type":"canceled_event","reason":"host_abandoned"})

    @database_sync_to_async
    def set_status(self, value, source=None):
        m = Match.objects.select_related("outing").get(pk=self.game["match_id"])
        m.status = value
        if source: m.challenge_source = source
        if value == "RUNNING": m.started_at = now()
        m.save()
        if value in ("COUNTDOWN","RUNNING","SUDDEN_DEATH"): Outing.objects.filter(pk=self.outing_id).update(status="playing")

    async def move(self, p, data):
        if self.game["status"] not in ("RUNNING","SUDDEN_DEATH"): return await self.error("INVALID_STATE", "Movement is not active.")
        try: seq=int(data["seq"]); dx=float(data["dx"]); dy=float(data["dy"])
        except Exception: return await self.error("INVALID_INPUT", "Invalid movement.")
        if seq<0 or not math.isfinite(dx) or not math.isfinite(dy) or not -1<=dx<=1 or not -1<=dy<=1:return await self.error("INVALID_INPUT","Movement values must be finite and within [-1,1].")
        if seq <= p["seq"]: return
        t=time.monotonic()
        if t-p.get("last_input_at",0)<0.05:return
        p["last_input_at"]=t
        p["seq"] = seq; length=math.hypot(dx,dy)
        if length > 1: dx/=length; dy/=length
        nx=p["x"]+dx*8; ny=p["y"]+dy*8
        if not collides(nx,p["y"]): p["x"]=nx
        if not collides(p["x"],ny): p["y"]=ny
        await self.broadcast_snapshot()

    async def begin_search(self, p, data):
        if self.game["status"] not in ("RUNNING","SUDDEN_DEATH"):return await self.error("INVALID_STATE","Search is not active.")
        point_id=data.get("point_id")
        if not isinstance(point_id,str):return await self.error("INVALID_INPUT","point_id must be a string.")
        point=POINTS.get(point_id)
        if not point: return await self.error("INVALID_INPUT", "Unknown search point.")
        if math.dist((p["x"],p["y"]),(point["x"],point["y"]))>48: return await self.error("OUT_OF_RANGE", "Move closer to search.")
        if p.get("searching"):return await self.error("INVALID_STATE","A search is already in progress.")
        p["searching"]=point_id;origin=(p["x"],p["y"])
        asyncio.create_task(self.complete_search(p,point_id,origin))

    async def complete_search(self,p,point_id,origin):
        await asyncio.sleep(.75)
        lock=LOCKS.get(str(self.game["match_id"]))
        if not lock:return
        async with lock:
            point=POINTS[point_id]
            if self.game["status"] not in ("RUNNING","SUDDEN_DEATH") or not p["connected"] or p.get("connection_channel")!=self.channel_name or math.dist((p["x"],p["y"]),origin)>1 or math.dist((p["x"],p["y"]),(point["x"],point["y"]))>48:
                p["searching"]=None
                if p.get("connection_channel")==self.channel_name:await self.send_json({"type":"search_result","data":{"match_id":str(self.game["match_id"]),"point_id":point_id,"result":"interrupted"}})
                await self.broadcast_snapshot();return
            result="empty"; item=None
            if point_id in self.game["claimed"]: result="already_claimed"
            else:
                item=next((x for x in self.game["ingredients"].values() if x["point_id"]==point_id),None)
                if item:
                    result="locked" if self.game["mode"]=="mystery_hunt" and item["id"] not in p["unlocked"] else "claimed"
                    if result=="claimed": self.game["claimed"][point_id]=self.uid; p["safe"]=True
            payload={"match_id":str(self.game["match_id"]),"point_id":point_id,"result":result}
            if result=="claimed":
                payload["ingredient_id"]=item["id"]
                await self.channel_layer.group_send(self.group,{"type":"claim_event","ingredient_id":item["id"],"user_id":self.uid})
                await self.finish_if_ready()
            p["searching"]=None
            if p.get("connection_channel")==self.channel_name:await self.send_json({"type":"search_result","data":payload})
            await self.broadcast_snapshot()

    async def answer(self,p,data):
        if self.game["status"] not in ("RUNNING","SUDDEN_DEATH"):return await self.error("INVALID_STATE","Clue answers are not active.")
        item=next((x for x in self.game["ingredients"].values() if x["clue"]["id"]==data.get("clue_id")),None)
        if not item or data.get("clue_id") not in p["issued"]:return await self.error("NOT_FOUND","Clue not found.")
        correct=data.get("choice_id")==item["clue"]["answer_id"]
        if correct:p["unlocked"].add(item["id"])
        await self.send_json({"type":"clue_result","data":{"match_id":str(self.game["match_id"]),"clue_id":data["clue_id"],"correct":correct,"ingredient_id":item["id"] if correct else None}})
        if correct: await self.private_state()

    async def npc(self,p):
        if self.game["status"] not in ("RUNNING","SUDDEN_DEATH"):return await self.error("INVALID_STATE","Interactions are not active.")
        npc=MAP["npc"]
        if math.dist((p["x"],p["y"]),(npc["x"],npc["y"]))>npc["interaction_radius"]:return await self.error("OUT_OF_RANGE","Move closer to the cafe host.")
        item=next((x for x in self.game["ingredients"].values() if x["point_id"] not in self.game["claimed"]),None)
        if not item:return
        level=min(self.game["hint_level"],2)
        p["issued"].add(item["clue"]["id"])
        await self.private_state()
        await self.channel_layer.group_send(self.group,{"type":"hint_event","ingredient_id":item["id"],"text":item["hints"][level],"level":level+1})
        if self.game["mode"]=="mystery_hunt":
            clue={k:v for k,v in item["clue"].items() if k!="answer_id"}
            await self.channel_layer.group_send(self.group,{"type":"clue_event","ingredient_id":item["id"],"clue":clue})

    async def tick(self):
        previous=time.monotonic()
        while self.game and self.game["status"] in ("COUNTDOWN","RUNNING","SUDDEN_DEATH"):
            g=self.game; t=time.monotonic()
            delta=t-previous;previous=t
            if g["status"]=="COUNTDOWN" and t>=g["started"]: g["status"]="RUNNING"; await self.set_status("RUNNING")
            if g["status"]=="RUNNING" and t>=g["ends"]: g["status"]="SUDDEN_DEATH";g["ends"]=t+30;g["hint_level"]=-1;await self.set_status("SUDDEN_DEATH")
            if g["status"]=="RUNNING" and t>=g["next_hint"]: await self.auto_hint(0);g["next_hint"]+=25
            if g["status"]=="SUDDEN_DEATH":
                elapsed=30-(g["ends"]-t); level=0 if elapsed<10 else 1 if elapsed<20 else 2
                if level>g["hint_level"]:g["hint_level"]=level;await self.auto_hint(level)
                if elapsed>=20:
                    for p in g["players"].values():p["unlocked"].update(x["id"] for x in g["ingredients"].values())
                if elapsed>=30:await self.cancel("sudden_death_timeout");return
            if any(p["deadline"] and t>=p["deadline"] for p in g["players"].values() if not p["safe"] and not p["exempt"]): await self.cancel("reconnect_timeout");return
            for p in g["players"].values():
                if p["connected"] and not p["safe"] and not p["exempt"] and t-p.get("last_heartbeat",t)>10:
                    p["connected"]=False;p["deadline"]=t+15
            paused=any(not p["connected"] and not p["safe"] and not p["exempt"] for p in g["players"].values())
            if paused:
                if g["status"]=="COUNTDOWN":g["started"]+=delta
                else:g["ends"]+=delta
            g["paused"]=paused
            g["remaining"]=max(0,int((g["ends"]-t)*1000));await self.broadcast_snapshot();await asyncio.sleep(.1)

    async def auto_hint(self,level):
        x=next((x for x in self.game["ingredients"].values() if x["point_id"] not in self.game["claimed"]),None)
        if x: await self.channel_layer.group_send(self.group,{"type":"hint_event","ingredient_id":x["id"],"text":x["hints"][level],"level":level+1})

    async def finish_if_ready(self):
        active=[p for p in self.game["players"].values() if not p["safe"] and not p["exempt"]]
        if len(active)==1:
            payer=active[0]["user"]
            try: await self.persist_result(payer)
            except Exception:
                self.game["status"]="CANCELED"
                await self.channel_layer.group_send(self.group,{"type":"canceled_event","reason":"server_restart"})
                return
            self.game["status"]="FINISHED"
            await self.channel_layer.group_send(self.group,{"type":"finished_event","payer_id":str(payer.id)})

    @database_sync_to_async
    @transaction.atomic
    def persist_result(self,payer):
        m=Match.objects.select_for_update().get(pk=self.game["match_id"])
        if m.status not in ("RUNNING","SUDDEN_DEATH"):raise ValueError("match no longer active")
        m.status="FINISHED";m.payer=payer;m.finished_at=now();m.save(update_fields=["status","payer","finished_at"])
        Outing.objects.filter(pk=self.outing_id).update(status="awaiting_payment")

    async def cancel(self,reason):
        self.game["status"]="CANCELED";await database_sync_to_async(Match.objects.filter(pk=self.game["match_id"]).update)(status="CANCELED")
        await database_sync_to_async(Outing.objects.filter(pk=self.outing_id).update)(status="lobby")
        await self.channel_layer.group_send(self.group,{"type":"canceled_event","reason":reason})

    async def broadcast_snapshot(self):
        g=self.game; players=[]
        for p in g["players"].values():
            players.append({"user":{"id":str(p["user"].id),"username":p["user"].username,"display_name":p["user"].display_name},"x":None if p["exempt"] else p["x"],"y":None if p["exempt"] else p["y"],"status":"PROTECTED" if p["exempt"] else "SAFE" if p["safe"] else "ACTIVE","connected":p["connected"],"last_input_seq":p["seq"],"searching_point_id":p["searching"]})
        snap={"match_id":str(g["match_id"]),"status":g["status"],"map_version":MAP["version"],"mode":g["mode"],"treat":g["treat"],"server_time_ms":int(time.time()*1000),"remaining_ms":g["remaining"],"paused":g.get("paused",False),"reconnect_deadlines":[{"user_id":u,"remaining_ms":max(0,int((p["deadline"]-time.monotonic())*1000))} for u,p in g["players"].items() if p["deadline"]],"players":players,"ingredients":[{"id":x["id"],"name":x["name"],"claimed_by":g["claimed"].get(x["point_id"])} for x in g["ingredients"].values()],"payer_id":None,"challenge_source":g["source"]}
        await self.channel_layer.group_send(self.group,{"type":"game_event","snapshot":snap})
    async def snapshot(self): await self.broadcast_snapshot()
    async def private_state(self):
        p=self.game["players"].get(self.uid) if self.game else None
        clues=[]
        if p and self.game["mode"]=="mystery_hunt":
            clues=[{k:v for k,v in x["clue"].items() if k!="answer_id"} for x in self.game["ingredients"].values() if x["clue"]["id"] in p["issued"] and x["id"] not in p["unlocked"] and x["point_id"] not in self.game["claimed"]]
        await self.send_json({"type":"private_state","data":{"match_id":str(self.game["match_id"]) if self.game else None,"unlocked_ingredient_ids":list(p["unlocked"]) if p else [],"active_clues":clues}})
    async def game_event(self,e):
        if self.game is None:self.game=GAMES.get(e["snapshot"]["match_id"])
        if self.game and self.uid in self.game["players"]:
            p=self.game["players"][self.uid];p["connected"]=True;p["connection_channel"]=self.channel_name;p["last_heartbeat"]=time.monotonic()
        await self.send_json({"type":"game_state","data":e["snapshot"]})
    async def claim_event(self,e):await self.send_json({"type":"ingredient_claimed","data":{"match_id":str(self.game["match_id"]),"ingredient_id":e["ingredient_id"],"user_id":e["user_id"]}})
    async def hint_event(self,e):await self.send_json({"type":"hint","data":{"match_id":str(self.game["match_id"]),"ingredient_id":e["ingredient_id"],"text":e["text"],"level":e["level"],"clue":None}})
    async def clue_event(self,e):await self.send_json({"type":"hint","data":{"match_id":str(self.game["match_id"]),"ingredient_id":e["ingredient_id"],"text":"Mystery clue","level":0,"clue":e["clue"]}})
    async def finished_event(self,e):await self.send_json({"type":"match_finished","data":{"match_id":str(self.game["match_id"]),"payer_id":e["payer_id"]}})
    async def canceled_event(self,e):await self.send_json({"type":"match_canceled","data":{"match_id":str(self.game["match_id"]),"reason":e["reason"]}})
    async def error(self,code,message):await self.send_json({"type":"error","data":{"code":code,"message":message}})

    async def disconnect(self, code):
        if getattr(self,"expiry_task",None):self.expiry_task.cancel()
        if getattr(self,"authed",False):
            await self.channel_layer.group_discard(self.group,self.channel_name)
            key=(str(self.outing_id),self.uid)
            if ONLINE_CHANNELS.get(key)==self.channel_name:
                ONLINE_CHANNELS.pop(key,None);ONLINE.get(str(self.outing_id),set()).discard(self.uid)
            p=self.game["players"].get(self.uid) if self.game else None
            if p and p.get("connection_channel")==self.channel_name and not p["safe"] and not p["exempt"]:
                p["connected"]=False;p["deadline"]=time.monotonic()+15
