import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  ShieldCheck,
  Store,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { BoothProfile } from '../types/stock';
import {
  ROLE_LABELS,
  type UserProfile,
  type UserRole,
} from '../types/multiStorage';
import {
  approveStoreJoinRequest,
  rejectStoreJoinRequest,
  updateStoreMemberAuthorization,
  type StoreJoinRequest,
  type StoreWorkspace,
} from '../services/storeWorkspaceService';

interface StoreAuthorizedPanelProps {
  activeStore: StoreWorkspace;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  joinRequests: StoreJoinRequest[];
  allBooths: BoothProfile[];
  roleLabels: Record<UserRole, string>;
  storeDocExists?: boolean;
}

const ASSIGNABLE_ROLES: UserRole[] = [
  'ADMIN_GUDANG_TOKO',
  'STAFF_GUDANG_EVENT',
  'STAFF_BOOTH',
  'TRANSPORTER',
];

export const StoreAuthorizedPanel: React.FC<StoreAuthorizedPanelProps> = ({
  activeStore,
  currentUser,
  allUsers,
  joinRequests,
  allBooths,
  roleLabels,
  storeDocExists = true,
}) => {
  const allowedAssignableRoles = ASSIGNABLE_ROLES;

  const [roleDraftByReq, setRoleDraftByReq] = useState<Record<string, UserRole>>({});
  const [boothDraftByReq, setBoothDraftByReq] = useState<Record<string, string[]>>({});
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);

  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('STAFF_BOOTH');
  const [editBoothIds, setEditBoothIds] = useState<string[]>([]);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const pendingRequests = useMemo(
    () => joinRequests.filter((r) => r.status === 'PENDING' && r.storeId === activeStore.id),
    [joinRequests, activeStore.id]
  );

  // Members strictly locked to this store by database storeId
  const storeMembers = useMemo(() => {
    return allUsers
      .filter((u) => {
        if (u.role === 'SUPER_ADMIN') return false;
        return u.storeId === activeStore.id;
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'id'));
  }, [allUsers, activeStore.id]);

  const boothNameById = useMemo(() => {
    const map = new Map<string, string>();
    allBooths.forEach((b) => map.set(b.id, b.name));
    return map;
  }, [allBooths]);

  const toggleBoothInList = (list: string[], boothId: string): string[] =>
    list.includes(boothId) ? list.filter((id) => id !== boothId) : [...list, boothId];

  const handleApprove = async (req: StoreJoinRequest) => {
    if (!storeDocExists) {
      setFeedback({
        type: 'err',
        text: 'Data toko ini belum tersimpan di server. Minta Developer menyimpan toko ini sekali di Panel Developer → Menu sebelum menyetujui staf baru.',
      });
      return;
    }
    const chosenRole = roleDraftByReq[req.id] || 'STAFF_BOOTH';
    const chosenBooths = boothDraftByReq[req.id] || [];
    setFeedback(null);
    setProcessingReqId(req.id);
    try {
      await approveStoreJoinRequest(currentUser, req, activeStore, chosenRole, chosenBooths);
      setFeedback({
        type: 'ok',
        text: `${req.displayName} disetujui masuk ke ${activeStore.name} sebagai ${
          roleLabels[chosenRole] || ROLE_LABELS[chosenRole]
        }.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'Gagal menyetujui permintaan masuk toko.',
      });
    } finally {
      setProcessingReqId(null);
    }
  };

  const handleReject = async (req: StoreJoinRequest) => {
    setFeedback(null);
    setProcessingReqId(req.id);
    try {
      await rejectStoreJoinRequest(req.id);
      setFeedback({
        type: 'ok',
        text: `Permintaan dari ${req.displayName} telah ditolak.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'Gagal menolak permintaan.',
      });
    } finally {
      setProcessingReqId(null);
    }
  };

  const startEditMember = (member: UserProfile) => {
    setEditingUid(member.uid);
    const initialRole = allowedAssignableRoles.includes(member.role) ? member.role : 'STAFF_BOOTH';
    setEditRole(initialRole);
    setEditBoothIds([...(member.assignedBoothIds || [])]);
    setFeedback(null);
  };

  const handleSaveMember = async (member: UserProfile) => {
    setSavingUid(member.uid);
    setFeedback(null);
    try {
      await updateStoreMemberAuthorization(
        member.uid,
        editRole,
        editBoothIds,
        activeStore.id,
        member.isActive
      );
      setEditingUid(null);
      setFeedback({
        type: 'ok',
        text: `Akses ${member.displayName} diperbarui menjadi ${
          roleLabels[editRole] || ROLE_LABELS[editRole]
        }.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error && !err.message.trim().startsWith('{')
            ? err.message
            : 'Gagal memperbarui hak akses anggota.',
      });
    } finally {
      setSavingUid(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Authorized — {activeStore.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur tim internal &amp; setujui staf baru yang masuk memakai Kode Toko{' '}
              {activeStore.code}.
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-xs font-mono font-semibold text-slate-700 shrink-0">
          <Store className="w-3.5 h-3.5" />
          Kode: {activeStore.code}
        </div>
      </div>

      {!currentUser.storeId && (
        <div className="px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <strong>Profil akun Anda belum terkunci ke ID toko ini di database.</strong> Daftar
            staf &amp; persetujuan akan aktif setelah <strong>Developer</strong> menekan{' '}
            <strong>Sinkronkan Toko Staf</strong> satu kali di{' '}
            <strong>Panel Developer → Menu</strong>.
          </div>
        </div>
      )}

      {!storeDocExists && (
        <div className="px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <div>
            <strong>Data toko belum tersimpan di server.</strong> Persetujuan staf baru dinonaktifkan
            sementara. Minta <strong>Developer</strong> membuka{' '}
            <strong>Panel Developer → Menu</strong> lalu simpan toko ini satu kali terlebih dahulu.
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <X className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-semibold hover:underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Pending Join Requests (Waiting in Lobby) */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <UserCheck className="w-4 h-4 text-amber-600" />
            Staf Menunggu di Lobby ({pendingRequests.length})
          </div>
          {pendingRequests.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
              <Clock className="w-3 h-3" />
              Perlu Persetujuan
            </span>
          )}
        </div>

        {pendingRequests.length === 0 ? (
          <div className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-5 text-center">
            Belum ada staf baru yang menunggu persetujuan dengan Kode Toko{' '}
            <strong className="font-mono text-slate-700">{activeStore.code}</strong>.
          </div>
        ) : (
          <div className="space-y-3">
            {pendingRequests.map((req) => {
              const selectedRole = roleDraftByReq[req.id] || 'STAFF_BOOTH';
              const selectedBooths = boothDraftByReq[req.id] || [];
              const busy = processingReqId === req.id;

              return (
                <div
                  key={req.id}
                  className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">{req.displayName}</div>
                      <div className="text-xs text-slate-600">{req.email}</div>
                      {req.note && (
                        <div className="text-xs text-slate-700 mt-1 italic">"{req.note}"</div>
                      )}
                    </div>

                    <select
                      value={selectedRole}
                      onChange={(e) =>
                        setRoleDraftByReq((prev) => ({
                          ...prev,
                          [req.id]: e.target.value as UserRole,
                        }))
                      }
                      aria-label={`Pilih role untuk ${req.displayName}`}
                      className="px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900"
                    >
                      {allowedAssignableRoles.map((r) => (
                        <option key={r} value={r}>
                          {roleLabels[r] || ROLE_LABELS[r]}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedRole === 'STAFF_BOOTH' && (
                    <div className="space-y-1.5 pt-2 border-t border-amber-200/70">
                      <div className="text-[11px] font-semibold text-slate-700">
                        Pilih Booth yang Diizinkan:
                      </div>
                      {allBooths.length === 0 ? (
                        <div className="text-[11px] text-slate-500">
                          Belum ada daftar Booth di toko ini. Anda dapat menambah Booth dulu lalu mengatur penugasan di bawah.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {allBooths.map((b) => {
                            const checked = selectedBooths.includes(b.id);
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() =>
                                  setBoothDraftByReq((prev) => ({
                                    ...prev,
                                    [req.id]: toggleBoothInList(prev[req.id] || [], b.id),
                                  }))
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                                  checked
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                                {b.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReject(req)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                    >
                      Tolak
                    </button>
                    <button
                      type="button"
                      disabled={busy || !storeDocExists}
                      onClick={() => void handleApprove(req)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      Setujui &amp; Beri Akses
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Active Store Members */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Users className="w-4 h-4 text-slate-500" />
          Tim Toko Ini ({storeMembers.length})
        </div>

        {storeMembers.length === 0 ? (
          <div className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-5 text-center">
            Belum ada anggota tim yang terdaftar untuk dikelola di toko ini.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
            {storeMembers.map((member) => {
              const isEditing = editingUid === member.uid;
              const isSelf = member.uid === currentUser.uid;
              const canEdit =
                !isSelf &&
                member.role !== 'SUPER_ADMIN' &&
                member.role !== 'SUPERVISOR_EVENT';
              const busy = savingUid === member.uid;

              return (
                <div key={member.uid} className="p-4 space-y-3 bg-white">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {member.displayName}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded">
                          {member.role === 'TRANSPORTER' && <Truck className="w-3 h-3" />}
                          {roleLabels[member.role] || ROLE_LABELS[member.role]}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] font-semibold text-blue-700">
                            (Akun Anda)
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate">{member.email}</div>
                      {member.role === 'STAFF_BOOTH' && !isEditing && (
                        <div className="text-[11px] text-slate-600 mt-1">
                          Booth:{' '}
                          <strong>
                            {member.assignedBoothIds.length > 0
                              ? member.assignedBoothIds
                                  .map((id) => boothNameById.get(id) || id)
                                  .join(', ')
                              : 'Belum dipilih'}
                          </strong>
                        </div>
                      )}
                    </div>

                    {canEdit && !isEditing && (
                      <button
                        type="button"
                        onClick={() => startEditMember(member)}
                        className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 shrink-0"
                      >
                        Atur Akses
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-700">Role:</span>
                        <select
                          value={editRole}
                          onChange={(e) => setEditRole(e.target.value as UserRole)}
                          className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
                        >
                          {allowedAssignableRoles.map((r) => (
                            <option key={r} value={r}>
                              {roleLabels[r] || ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {editRole === 'STAFF_BOOTH' && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-700">
                            Pilih Booth yang Diizinkan:
                          </div>
                          {allBooths.length === 0 ? (
                            <div className="text-[11px] text-slate-500">
                              Belum ada Booth di toko ini.
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {allBooths.map((b) => {
                                const checked = editBoothIds.includes(b.id);
                                return (
                                  <button
                                    key={b.id}
                                    type="button"
                                    onClick={() =>
                                      setEditBoothIds((prev) => toggleBoothInList(prev, b.id))
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                                      checked
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                    }`}
                                  >
                                    {checked && <Check className="w-3 h-3" />}
                                    {b.name}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditingUid(null)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleSaveMember(member)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                        >
                          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Simpan
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
