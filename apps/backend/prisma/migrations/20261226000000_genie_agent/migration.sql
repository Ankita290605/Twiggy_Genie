ALTER TABLE public.user_profiles
  ADD COLUMN preferred_spice_level INTEGER,
  ADD COLUMN preferred_cuisines TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN disliked_ingredients TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN genie_lease_token UUID,
  ADD COLUMN genie_lease_until TIMESTAMPTZ(6);

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_spice_preference_chk CHECK (preferred_spice_level IS NULL OR preferred_spice_level BETWEEN 0 AND 5),
  ADD CONSTRAINT user_profiles_cuisine_count_chk CHECK (cardinality(preferred_cuisines) <= 10),
  ADD CONSTRAINT user_profiles_disliked_count_chk CHECK (cardinality(disliked_ingredients) <= 20),
  ADD CONSTRAINT user_profiles_genie_lease_pair_chk CHECK ((genie_lease_token IS NULL) = (genie_lease_until IS NULL));

CREATE TABLE public.conversations (
  id UUID NOT NULL,
  user_id UUID NOT NULL,
  title VARCHAR(120) NOT NULL,
  context JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT conversations_pkey PRIMARY KEY (id),
  CONSTRAINT conversations_version_chk CHECK (version >= 0),
  CONSTRAINT conversations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE public.conversation_messages (
  id UUID NOT NULL,
  conversation_id UUID NOT NULL,
  role VARCHAR(16) NOT NULL,
  content JSONB NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT conversation_messages_pkey PRIMARY KEY (id),
  CONSTRAINT conversation_messages_role_chk CHECK (role IN ('user', 'assistant', 'tool')),
  CONSTRAINT conversation_messages_conversation_id_fkey FOREIGN KEY (conversation_id) REFERENCES public.conversations(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX conversations_user_id_updated_at_id_idx ON public.conversations(user_id, updated_at, id);
CREATE INDEX conversation_messages_conversation_id_created_at_id_idx ON public.conversation_messages(conversation_id, created_at, id);

REVOKE ALL PRIVILEGES ON TABLE public.conversations, public.conversation_messages FROM PUBLIC, anon, authenticated;
