from decimal import Decimal, InvalidOperation
from django.db import transaction
from django.db.models import Q
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.shortcuts import get_object_or_404
from django.contrib.auth import authenticate
from rest_framework import status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny
from rest_framework_simplejwt.tokens import RefreshToken
from .models import User, FriendRequest, Friendship, Group, Outing, OutingParticipant, Match, Payment

def user_row(u): return {"id": str(u.id), "username": u.username, "display_name": u.display_name}
def group_row(g):
    last=Payment.objects.filter(outing__group=g).select_related("payer").order_by("-confirmed_at").first()
    return {"id": str(g.id), "name": g.name, "members": [user_row(u) for u in g.members.order_by("username")], "previous_payer": user_row(last.payer) if last else None}
def outing_row(o):
    return {"id": str(o.id), "group_id": str(o.group_id), "host_id": str(o.host_id), "treat": o.treat, "mode": o.mode,
      "status": o.status, "config_version": o.config_version, "participants": [{"user": user_row(p.user), "exempt": p.exempt, "approved": p.approved, "ready": p.ready} for p in o.outingparticipant_set.select_related("user")],
      "match_id": str(o.match_id) if o.match_id else None, "payer_id": str(o.match.payer_id) if o.match_id and o.match.payer_id else None}
def err(code, message, status_code=400): return Response({"error": {"code": code, "message": message}}, status=status_code)
def participant(o, u): return o.outingparticipant_set.filter(user=u).exists()
def payment_row(p): return {"id": str(p.id), "outing_id": str(p.outing_id), "match_id": str(p.match_id), "payer": user_row(p.payer), "amount": str(p.amount), "currency": p.currency, "note": p.note, "confirmed_at": p.confirmed_at.isoformat()}

class SignupView(APIView):
    permission_classes = [AllowAny]
    def post(self, request):
        username = str(request.data.get("username", "")).strip().lower(); name = str(request.data.get("display_name", "")).strip(); password = request.data.get("password", "")
        if not username or len(username)>32 or not name or len(name)>60 or not isinstance(password, str) or len(password)<8: return err("INVALID_INPUT", "Valid username, display_name and password (8+ characters) are required.")
        if User.objects.filter(username=username).exists(): return err("INVALID_INPUT", "Username is already in use.")
        u = User.objects.create_user(username, name, password); r = RefreshToken.for_user(u)
        return Response({"user":user_row(u), "access":str(r.access_token), "refresh":str(r)}, status=201)

class LoginView(APIView):
    permission_classes = [AllowAny]
    def post(self, request):
        u = authenticate(username=str(request.data.get("username", "")).lower(), password=request.data.get("password", ""))
        if not u: return err("UNAUTHENTICATED", "Username or password is incorrect.", 401)
        r=RefreshToken.for_user(u); return Response({"user":user_row(u), "access":str(r.access_token), "refresh":str(r)})

class LogoutView(APIView):
    def post(self, request):
        try: RefreshToken(request.data.get("refresh", "")).blacklist()
        except Exception: return err("INVALID_INPUT", "Invalid refresh token.")
        return Response({"ok":True})

class MeView(APIView):
    def get(self, request): return Response(user_row(request.user))

class UserSearchView(APIView):
    def get(self, request):
        q=request.query_params.get("q", "").strip()
        if len(q)<2: return Response([])
        return Response([user_row(u) for u in User.objects.filter(Q(username__icontains=q)|Q(display_name__icontains=q)).exclude(pk=request.user.pk)[:30]])

class FriendRequestView(APIView):
    def get(self, request): return Response([{"id":str(x.id),"sender":user_row(x.sender),"recipient":user_row(x.recipient),"status":x.status} for x in FriendRequest.objects.filter(Q(sender=request.user)|Q(recipient=request.user))])
    def post(self, request, pk=None):
        if pk: return self.respond(request, pk)
        try: target=User.objects.get(pk=request.data.get("recipient_id"))
        except (User.DoesNotExist, ValueError, TypeError): return err("NOT_FOUND", "Recipient not found.", 404)
        if target==request.user: return err("INVALID_INPUT", "Cannot friend yourself.")
        if Friendship.objects.filter(Q(low_user=request.user,high_user=target)|Q(low_user=target,high_user=request.user)).exists(): return err("INVALID_STATE", "Already friends.", 409)
        obj,created=FriendRequest.objects.get_or_create(sender=request.user,recipient=target)
        if not created and obj.status=="pending": return err("INVALID_STATE", "Request already exists.", 409)
        obj.status="pending"; obj.save(); return Response({"id":str(obj.id),"sender":user_row(obj.sender),"recipient":user_row(obj.recipient),"status":obj.status}, status=201)
    def respond(self, request, pk):
        obj=get_object_or_404(FriendRequest, pk=pk)
        if obj.recipient_id!=request.user.id: return err("FORBIDDEN", "Only the recipient may respond.",403)
        action=request.data.get("action")
        if obj.status!="pending" or action not in ("accept","decline"): return err("INVALID_STATE", "Request cannot be changed.",409)
        obj.status="accepted" if action=="accept" else "declined"; obj.save()
        if action=="accept":
            low,high=sorted([obj.sender,obj.recipient],key=lambda u:str(u.id)); Friendship.objects.get_or_create(low_user=low,high_user=high)
        return Response({"id":str(obj.id),"sender":user_row(obj.sender),"recipient":user_row(obj.recipient),"status":obj.status})

class FriendsView(APIView):
    def get(self, request):
        qs=Friendship.objects.filter(Q(low_user=request.user)|Q(high_user=request.user))
        return Response([user_row(x.high_user if x.low_user_id==request.user.id else x.low_user) for x in qs.select_related("low_user","high_user")])
    def delete(self, request, user_id=None):
        if user_id is None: return err("NOT_FOUND","Friend not found.",404)
        Friendship.objects.filter(Q(low_user=request.user,high_user_id=user_id)|Q(low_user_id=user_id,high_user=request.user)).delete(); return Response({"ok":True})

class GroupView(APIView):
    def get(self, request): return Response([group_row(g) for g in request.user.billbite_groups.all()])
    def post(self, request):
        member_ids=request.data.get("member_ids",[])
        if not isinstance(member_ids,list):return err("INVALID_INPUT","member_ids must be an array.")
        ids=set(map(str,member_ids)); ids.add(str(request.user.id))
        if len(ids)>6: return err("INVALID_INPUT","Groups support at most six members.")
        members=list(User.objects.filter(id__in=ids))
        if len(members)!=len(ids): return err("NOT_FOUND","A group member was not found.",404)
        allowed={str(request.user.id)}
        for f in Friendship.objects.filter(Q(low_user=request.user)|Q(high_user=request.user)):
            allowed.add(str(f.high_user_id if f.low_user_id==request.user.id else f.low_user_id))
        if not ids.issubset(allowed): return err("FORBIDDEN","Group members must be accepted friends.",403)
        key=":".join(sorted(ids)); g,created=Group.objects.get_or_create(membership_key=key,defaults={"name":request.data.get("name")})
        if created: g.members.set(members)
        return Response(group_row(g), status=201 if created else 200)

class GroupDetailView(APIView):
    def get(self,request,pk):
        g=get_object_or_404(Group,pk=pk)
        if not g.members.filter(pk=request.user.pk).exists(): return err("FORBIDDEN","Group access denied.",403)
        return Response(group_row(g))

def validate_outing(group, actor, data):
    treat=data.get("treat"); mode=data.get("mode"); raw_ids=data.get("participant_ids",[]);raw_exempt=data.get("exempt_ids",[])
    if not isinstance(raw_ids,list) or not isinstance(raw_exempt,list):return None,"INVALID_INPUT","participant_ids and exempt_ids must be arrays."
    ids=set(map(str,raw_ids)); ids.add(str(actor.id)); exempt=set(map(str,raw_exempt))
    if not isinstance(treat,str) or not 1<=len(treat.strip())<=60 or mode not in ("ingredient_hunt","mystery_hunt"): return None,"INVALID_INPUT","Invalid treat or mode."
    if not ids.issubset(set(str(x) for x in group.members.values_list("id",flat=True))) or not exempt.issubset(ids) or len(ids)>6: return None,"INVALID_INPUT","Participants must be group members; up to six attendees."
    if len(ids-exempt)<2: return None,"INVALID_INPUT","At least two non-exempt attendees are required."
    return (ids,exempt),None,None

class OutingView(APIView):
    def get(self,request,pk):
        g=get_object_or_404(Group,pk=pk)
        if not g.members.filter(pk=request.user.pk).exists(): return err("FORBIDDEN","Group access denied.",403)
        return Response([outing_row(o) for o in g.outings.all()])
    @transaction.atomic
    def post(self,request,pk):
        g=get_object_or_404(Group,pk=pk)
        if not g.members.filter(pk=request.user.pk).exists(): return err("FORBIDDEN","Group access denied.",403)
        if g.outings.filter(status__in=["lobby","playing","awaiting_payment"]).exists(): return err("INVALID_STATE","Group already has an unresolved outing.",409)
        v,c,m=validate_outing(g,request.user,request.data)
        if c:return err(c,m)
        ids,exempt=v; o=Outing.objects.create(group=g,host=request.user,treat=request.data["treat"].strip(),mode=request.data["mode"])
        users=User.objects.filter(id__in=ids)
        OutingParticipant.objects.bulk_create([OutingParticipant(outing=o,user=u,exempt=str(u.id) in exempt) for u in users])
        match=Match.objects.create(outing=o); o.match=match;o.save(update_fields=["match"])
        return Response(outing_row(o),status=201)

class OutingDetailView(APIView):
    def get(self,request,pk):
        o=get_object_or_404(Outing,pk=pk)
        if not o.group.members.filter(pk=request.user.pk).exists(): return err("FORBIDDEN","Outing access denied.",403)
        return Response(outing_row(o))
    @transaction.atomic
    def patch(self,request,pk):
        o=get_object_or_404(Outing.objects.select_for_update(),pk=pk)
        if o.host_id!=request.user.id:return err("FORBIDDEN","Host only.",403)
        if o.status!="lobby":return err("INVALID_STATE","Only lobby outings may be edited.",409)
        if o.match_id and o.match.status!="LOBBY":return err("INVALID_STATE","Match preparation has already started.",409)
        v,c,m=validate_outing(o.group,request.user,request.data)
        if c:return err(c,m)
        ids,exempt=v; o.treat=request.data["treat"].strip();o.mode=request.data["mode"];o.config_version+=1;o.save()
        o.outingparticipant_set.exclude(user_id__in=ids).delete()
        for u in User.objects.filter(id__in=ids): OutingParticipant.objects.update_or_create(outing=o,user=u,defaults={"exempt":str(u.id) in exempt,"approved":False,"ready":False})
        async_to_sync(get_channel_layer().group_send)("outing_"+str(o.id),{"type":"lobby_broadcast"})
        return Response(outing_row(o))

class MatchListView(APIView):
    def get(self,request,pk):
        o=get_object_or_404(Outing,pk=pk)
        if not o.group.members.filter(pk=request.user.pk).exists(): return err("FORBIDDEN","Outing access denied.",403)
        return Response([{"id":str(m.id),"outing_id":str(o.id),"status":m.status,"payer_id":str(m.payer_id) if m.payer_id else None,"challenge_source":m.challenge_source or None,"started_at":m.started_at,"finished_at":m.finished_at} for m in o.matches.all()])

class PaymentView(APIView):
    def get(self,request,pk):
        g=get_object_or_404(Group,pk=pk)
        if not g.members.filter(pk=request.user.pk).exists(): return err("FORBIDDEN","Group access denied.",403)
        return Response([payment_row(x) for x in Payment.objects.filter(outing__group=g).select_related("payer")])
    @transaction.atomic
    def post(self,request,pk):
        o=get_object_or_404(Outing.objects.select_for_update(),pk=pk)
        if not participant(o,request.user):return err("FORBIDDEN","Only outing participants may confirm payment.",403)
        m=o.match
        if not m or m.status!="FINISHED" or m.payer_id!=request.user.id:return err("FORBIDDEN","Only the declared payer may confirm payment.",403)
        try: amount=Decimal(str(request.data.get("amount")))
        except (InvalidOperation,TypeError):return err("INVALID_INPUT","Amount must be positive.")
        note=request.data.get("note","")
        if not isinstance(note,str) or not amount.is_finite() or amount<=0 or amount.as_tuple().exponent < -2 or len(note)>240:return err("INVALID_INPUT","Amount must be positive with up to two decimals; note limit is 240 characters.")
        prior=Payment.objects.filter(outing=o).first()
        if prior:
            if prior.amount==amount and prior.note==note:return Response(payment_row(prior))
            return err("ALREADY_PAID","This outing already has a different payment record.",409)
        p=Payment.objects.create(outing=o,match=m,payer=request.user,amount=amount,note=note);o.status="paid";o.save(update_fields=["status"])
        return Response(payment_row(p),status=201)
