import uuid
from django.conf import settings
from django.db import models
from django.contrib.auth.models import AbstractBaseUser, PermissionsMixin, BaseUserManager

class UserManager(BaseUserManager):
    def create_user(self, username, display_name, password=None, **extra):
        if not username: raise ValueError("username required")
        user = self.model(username=username.lower(), display_name=display_name, **extra)
        user.set_password(password); user.save(using=self._db); return user
    def create_superuser(self, username, display_name="Admin", password=None, **extra):
        extra.update(is_staff=True, is_superuser=True)
        return self.create_user(username, display_name, password, **extra)

class User(AbstractBaseUser, PermissionsMixin):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    username = models.CharField(max_length=32, unique=True)
    display_name = models.CharField(max_length=60)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(auto_now_add=True)
    objects = UserManager()
    USERNAME_FIELD = "username"
    REQUIRED_FIELDS = ["display_name"]
    def __str__(self): return self.username

class FriendRequest(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="sent_friend_requests")
    recipient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="received_friend_requests")
    status = models.CharField(max_length=12, default="pending")
    class Meta: constraints = [models.UniqueConstraint(fields=["sender", "recipient"], name="friend_request_direction_unique")]

class Friendship(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    low_user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="friend_low")
    high_user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="friend_high")
    class Meta: constraints = [models.UniqueConstraint(fields=["low_user", "high_user"], name="friend_pair_unique")]

class Group(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=60, null=True, blank=True)
    membership_key = models.CharField(max_length=1100, unique=True)
    members = models.ManyToManyField(settings.AUTH_USER_MODEL, related_name="billbite_groups")

class Outing(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(Group, on_delete=models.PROTECT, related_name="outings")
    host = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    treat = models.CharField(max_length=60)
    mode = models.CharField(max_length=20, choices=[("ingredient_hunt", "Ingredient Hunt"), ("mystery_hunt", "Mystery Hunt")])
    status = models.CharField(max_length=20, default="lobby")
    config_version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    match = models.ForeignKey("Match", null=True, blank=True, on_delete=models.SET_NULL, related_name="current_for_outings")
    participants = models.ManyToManyField(settings.AUTH_USER_MODEL, through="OutingParticipant", related_name="billbite_outings")

class OutingParticipant(models.Model):
    outing = models.ForeignKey(Outing, on_delete=models.CASCADE)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    exempt = models.BooleanField(default=False)
    approved = models.BooleanField(default=False)
    ready = models.BooleanField(default=False)
    class Meta: constraints = [models.UniqueConstraint(fields=["outing", "user"], name="outing_user_unique")]

class Match(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    outing = models.ForeignKey(Outing, on_delete=models.CASCADE, related_name="matches")
    attempt = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=20, default="LOBBY")
    payer = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT)
    challenge_source = models.CharField(max_length=10, blank=True)
    map_version = models.CharField(max_length=20, default="cafe.v1")
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    class Meta: constraints = [models.UniqueConstraint(fields=["outing", "attempt"], name="outing_attempt_unique")]

class Payment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    outing = models.OneToOneField(Outing, on_delete=models.PROTECT, related_name="payment")
    match = models.OneToOneField(Match, on_delete=models.PROTECT)
    payer = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    note = models.CharField(max_length=240, blank=True)
    confirmed_at = models.DateTimeField(auto_now_add=True)
