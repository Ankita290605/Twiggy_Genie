-- Phase 1 uses Prisma through the server's postgres connection. Supabase
-- client roles have no direct table access in this architecture.
-- Revoke all table privileges, including TRUNCATE, REFERENCES, TRIGGER,
-- and MAINTAIN, from Data API client roles and PUBLIC. The table owner and
-- service_role retain their existing privileges for server-side operations.
REVOKE ALL PRIVILEGES ON TABLE
    public.users,
    public.user_profiles,
    public.restaurants,
    public.dishes
FROM PUBLIC, anon, authenticated;
