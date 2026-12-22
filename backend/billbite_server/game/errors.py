from rest_framework.views import exception_handler as drf_exception_handler

def exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is None: return None
    code = "UNAUTHENTICATED" if response.status_code == 401 else "FORBIDDEN" if response.status_code == 403 else "NOT_FOUND" if response.status_code == 404 else "INVALID_INPUT" if response.status_code == 400 else "SERVER_ERROR"
    detail = response.data.get("detail") if isinstance(response.data, dict) else None
    response.data = {"error": {"code": code, "message": str(detail or "Request could not be completed.")}}
    return response
