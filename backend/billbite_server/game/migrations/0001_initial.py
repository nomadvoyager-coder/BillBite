import uuid
import django.contrib.auth.models
import django.contrib.auth.validators
import django.utils.timezone
from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion

class Migration(migrations.Migration):
    initial = True
    dependencies = [
        ("auth", "0012_alter_user_first_name_max_length"),
    ]
    operations = [
        migrations.CreateModel(name="User", fields=[
            ("password", models.CharField(max_length=128, verbose_name="password")),
            ("last_login", models.DateTimeField(blank=True, null=True, verbose_name="last login")),
            ("is_superuser", models.BooleanField(default=False, help_text="Designates that this user has all permissions without explicitly assigning them.", verbose_name="superuser status")),
            ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ("username", models.CharField(max_length=32, unique=True)),
            ("display_name", models.CharField(max_length=60)),
            ("is_active", models.BooleanField(default=True)),
            ("is_staff", models.BooleanField(default=False)),
            ("date_joined", models.DateTimeField(auto_now_add=True)),
            ("groups", models.ManyToManyField(blank=True, help_text="The groups this user belongs to. A user will get all permissions granted to each of their groups.", related_name="user_set", related_query_name="user", to="auth.group", verbose_name="groups")),
            ("user_permissions", models.ManyToManyField(blank=True, help_text="Specific permissions for this user.", related_name="user_set", related_query_name="user", to="auth.permission", verbose_name="user permissions")),
        ], options={"abstract": False}),
        migrations.CreateModel(name="Group", fields=[
            ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ("name", models.CharField(blank=True, max_length=60, null=True)),
            ("membership_key", models.CharField(max_length=1100, unique=True)),
            ("members", models.ManyToManyField(related_name="billbite_groups", to=settings.AUTH_USER_MODEL)),
        ]),
        migrations.CreateModel(name="FriendRequest", fields=[
            ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ("status", models.CharField(default="pending", max_length=12)),
            ("recipient", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="received_friend_requests", to=settings.AUTH_USER_MODEL)),
            ("sender", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="sent_friend_requests", to=settings.AUTH_USER_MODEL)),
        ], options={"constraints": [models.UniqueConstraint(fields=("sender", "recipient"), name="friend_request_direction_unique")]}),
        migrations.CreateModel(name="Friendship", fields=[
            ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ("high_user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="friend_high", to=settings.AUTH_USER_MODEL)),
            ("low_user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="friend_low", to=settings.AUTH_USER_MODEL)),
        ], options={"constraints": [models.UniqueConstraint(fields=("low_user", "high_user"), name="friend_pair_unique")]}),
        migrations.CreateModel(name="Outing", fields=[
            ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ("treat", models.CharField(max_length=60)),
            ("mode", models.CharField(choices=[("ingredient_hunt", "Ingredient Hunt"), ("mystery_hunt", "Mystery Hunt")], max_length=20)),
            ("status", models.CharField(default="lobby", max_length=20)),
            ("config_version", models.PositiveIntegerField(default=1)),
            ("created_at", models.DateTimeField(auto_now_add=True)),
            ("group", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="outings", to="game.group")),
            ("host", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
        ]),
        migrations.CreateModel(name="Match", fields=[
            ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ("attempt", models.PositiveIntegerField(default=1)),
            ("status", models.CharField(default="LOBBY", max_length=20)),
            ("challenge_source", models.CharField(blank=True, max_length=10)),
            ("map_version", models.CharField(default="cafe.v1", max_length=20)),
            ("started_at", models.DateTimeField(blank=True, null=True)),
            ("finished_at", models.DateTimeField(blank=True, null=True)),
            ("outing", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="matches", to="game.outing")),
            ("payer", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
        ], options={"constraints": [models.UniqueConstraint(fields=("outing", "attempt"), name="outing_attempt_unique")]}),
        migrations.AddField(model_name="outing", name="match", field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="current_for_outings", to="game.match")),
        migrations.CreateModel(name="OutingParticipant", fields=[
            ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
            ("exempt", models.BooleanField(default=False)),
            ("approved", models.BooleanField(default=False)),
            ("ready", models.BooleanField(default=False)),
            ("outing", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="game.outing")),
            ("user", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
        ], options={"constraints": [models.UniqueConstraint(fields=("outing", "user"), name="outing_user_unique")]}),
        migrations.AddField(model_name="outing", name="participants", field=models.ManyToManyField(related_name="billbite_outings", through="game.OutingParticipant", to=settings.AUTH_USER_MODEL)),
        migrations.CreateModel(name="Payment", fields=[
            ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
            ("amount", models.DecimalField(decimal_places=2, max_digits=10)),
            ("currency", models.CharField(default="INR", max_length=3)),
            ("note", models.CharField(blank=True, max_length=240)),
            ("confirmed_at", models.DateTimeField(auto_now_add=True)),
            ("match", models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, to="game.match")),
            ("outing", models.OneToOneField(on_delete=django.db.models.deletion.PROTECT, related_name="payment", to="game.outing")),
            ("payer", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, to=settings.AUTH_USER_MODEL)),
        ]),
    ]
