from django.urls import path, include
from rest_framework_simplejwt.views import TokenRefreshView
from game.views import SignupView, LoginView, LogoutView, MeView, UserSearchView, FriendsView, FriendRequestView, GroupView, GroupDetailView, OutingView, OutingDetailView, MatchListView, PaymentView

urlpatterns = [
    path("api/v1/auth/signup/", SignupView.as_view()), path("api/v1/auth/login/", LoginView.as_view()),
    path("api/v1/auth/refresh/", TokenRefreshView.as_view()), path("api/v1/auth/logout/", LogoutView.as_view()),
    path("api/v1/me/", MeView.as_view()), path("api/v1/users/", UserSearchView.as_view()),
    path("api/v1/friends/", FriendsView.as_view()), path("api/v1/friend-requests/", FriendRequestView.as_view()),
    path("api/v1/friends/<str:user_id>/", FriendsView.as_view()),
    path("api/v1/friend-requests/<uuid:pk>/respond/", FriendRequestView.as_view()),
    path("api/v1/groups/", GroupView.as_view()), path("api/v1/groups/<uuid:pk>/", GroupDetailView.as_view()),
    path("api/v1/groups/<uuid:pk>/outings/", OutingView.as_view()), path("api/v1/groups/<uuid:pk>/payments/", PaymentView.as_view()),
    path("api/v1/outings/<uuid:pk>/", OutingDetailView.as_view()), path("api/v1/outings/<uuid:pk>/matches/", MatchListView.as_view()),
    path("api/v1/outings/<uuid:pk>/payment/", PaymentView.as_view()),
]
