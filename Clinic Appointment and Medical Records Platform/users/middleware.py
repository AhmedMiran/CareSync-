# users/middleware.py

from django.db import connection
from django.conf import settings

class QueryCountDebugMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # Only run this in development
        if not settings.DEBUG:
            return self.get_response(request)

        # Clear old queries before the request starts
        connection.queries_log.clear()
        
        # Process the request
        response = self.get_response(request)
        
        # Count the queries and attach to the response header
        query_count = len(connection.queries)
        response['X-Query-Count'] = str(query_count)
        
        return response