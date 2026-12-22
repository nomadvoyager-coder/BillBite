from django.urls import re_path
from .consumers import OutingConsumer
websocket_urlpatterns = [re_path(r"^ws/outings/(?P<outing_id>[0-9a-fA-F-]+)/$", OutingConsumer.as_asgi())]
