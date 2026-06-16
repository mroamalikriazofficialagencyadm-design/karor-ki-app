---
name: Supabase RLS self-reference infinite recursion
description: RLS policy on a table that queries the same table causes infinite recursion in PostgreSQL — fix pattern using SECURITY DEFINER function
---

## The Rule
Never write an RLS policy on table T that contains a subquery `SELECT … FROM T`. PostgreSQL evaluates the policy for every row access, including the subquery, which triggers the policy again — infinite recursion.

**Why:** PostgreSQL RLS policies are row-level filters applied at query time. A self-referencing policy creates a cycle: accessing the table triggers the policy, which accesses the table again.

**How to apply:** Whenever an RLS policy needs to check membership in the same table (e.g. "user can see rows in malik_room_members if they are also in malik_room_members"), extract the check into a `SECURITY DEFINER` SQL function. SECURITY DEFINER bypasses RLS for that function's queries, breaking the cycle.

## Fix Pattern

```sql
-- 1. Create a SECURITY DEFINER helper
CREATE OR REPLACE FUNCTION is_malik_member(p_room_id text, p_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM malik_room_members
    WHERE room_id = p_room_id AND user_id = p_user_id
  );
$$;

-- 2. Use the helper in all policies that need the membership check
CREATE POLICY "Members view room members"
  ON malik_room_members FOR SELECT
  USING (is_malik_member(room_id, auth.uid()));
```

## Affected tables in this project
- malik_room_members (self-reference)
- malik_rooms (references malik_room_members)
- malik_messages (references malik_room_members)
