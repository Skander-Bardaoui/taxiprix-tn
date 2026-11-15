class ServiceError(Exception):
    status_code = 502
    code = "upstream_error"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class UpstreamTimeoutError(ServiceError):
    status_code = 504
    code = "upstream_timeout"


class UpstreamQuotaExceededError(ServiceError):
    status_code = 503
    code = "upstream_quota_exceeded"


class UpstreamUnavailableError(ServiceError):
    status_code = 502
    code = "upstream_unavailable"


class UpstreamInvalidResponseError(ServiceError):
    status_code = 502
    code = "upstream_invalid_response"


class RouteNotFoundError(ServiceError):
    status_code = 422
    code = "route_not_found"


class RoutingNotConfiguredError(ServiceError):
    status_code = 503
    code = "routing_not_configured"


class RoutingAuthenticationError(ServiceError):
    status_code = 503
    code = "routing_authentication_failed"
