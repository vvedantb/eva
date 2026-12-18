# Faster Eva MCP requests

Pings and initialization skip Eva tool construction. Direct Eva calls skip Supabase discovery and register only the requested visible tool. Catalog requests, code mode and Supabase calls retain discovery. Owner and feature flag lookups run concurrently when both are needed.
