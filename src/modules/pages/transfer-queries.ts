import "server-only";
import { createUserClient } from "@/lib/supabase/server";
import type { TransferTargetType } from "./transfer-schemas";

export type IncomingTransfer = {
  id: string;
  targetType: TransferTargetType;
  targetId: string;
  targetLabel: string | null;
  fromHandle: string | null;
  createdAt: string;
};

export type OutgoingTransfer = {
  id: string;
  targetType: TransferTargetType;
  targetId: string;
  toHandle: string | null;
};

type TransferRow = {
  id: string;
  target_type: string;
  target_id: string;
  target_label: string | null;
  created_at: string;
  from_user: { handle: string | null } | null;
};

/**
 * FR-SUB-11: open transfers offered to the signed-in user ("Transfers waiting for you" on
 * /me/submissions). RLS already limits rows to ones the caller is a party to.
 */
export async function listIncomingTransfers(userId: string): Promise<IncomingTransfer[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .from("ownership_transfers")
    .select("id, target_type, target_id, target_label, created_at, from_user:profiles!ownership_transfers_from_user_fkey(handle)")
    .eq("to_user", userId)
    .eq("status", "open")
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) throw new Error(`listIncomingTransfers failed: ${error.code ?? error.message}`);

  return ((data ?? []) as unknown as TransferRow[]).map((r) => ({
    id: r.id,
    targetType: r.target_type as TransferTargetType,
    targetId: r.target_id,
    targetLabel: r.target_label,
    fromHandle: r.from_user?.handle ?? null,
    createdAt: r.created_at,
  }));
}

type OutgoingRow = {
  id: string;
  target_type: string;
  target_id: string;
  to_user: { handle: string | null } | null;
};

/**
 * FR-SUB-11: the caller's own open outgoing transfers (started by them, not yet accepted), so
 * /me/submissions can show "Transfer to @x pending" with a Cancel button instead of the start form.
 */
export async function listOutgoingTransfers(userId: string): Promise<OutgoingTransfer[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .from("ownership_transfers")
    .select("id, target_type, target_id, to_user:profiles!ownership_transfers_to_user_fkey(handle)")
    .eq("from_user", userId)
    .eq("status", "open")
    .gt("expires_at", new Date().toISOString());
  if (error) throw new Error(`listOutgoingTransfers failed: ${error.code ?? error.message}`);

  return ((data ?? []) as unknown as OutgoingRow[]).map((r) => ({
    id: r.id,
    targetType: r.target_type as TransferTargetType,
    targetId: r.target_id,
    toHandle: r.to_user?.handle ?? null,
  }));
}

export type AssistedTransfer = {
  id: string;
  targetType: TransferTargetType;
  targetLabel: string | null;
  toHandle: string | null;
  reason: string | null;
  resolvedAt: string | null;
};

type AssistedRow = {
  id: string;
  target_type: string;
  target_label: string | null;
  reason: string | null;
  resolved_at: string | null;
  to_user: { handle: string | null } | null;
};

/**
 * FR-SUB-12: items moved away from the caller by an admin (assisted transfers, already
 * `accepted` the moment they're created) in the last 30 days, so the previous owner still sees
 * the change and reason on /me/submissions even though it never showed up as "open". RLS
 * (`ownership_transfers_read`) already lets `from_user` read these rows.
 */
export async function listRecentAssistedTransfers(userId: string): Promise<AssistedTransfer[]> {
  const supabase = await createUserClient();
  const { data, error } = await supabase
    .from("ownership_transfers")
    .select("id, target_type, target_label, reason, resolved_at, to_user:profiles!ownership_transfers_to_user_fkey(handle)")
    .eq("from_user", userId)
    .eq("assisted", true)
    .gt("resolved_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
    .order("resolved_at", { ascending: false });
  if (error) throw new Error(`listRecentAssistedTransfers failed: ${error.code ?? error.message}`);

  return ((data ?? []) as unknown as AssistedRow[]).map((r) => ({
    id: r.id,
    targetType: r.target_type as TransferTargetType,
    targetLabel: r.target_label,
    toHandle: r.to_user?.handle ?? null,
    reason: r.reason,
    resolvedAt: r.resolved_at,
  }));
}
