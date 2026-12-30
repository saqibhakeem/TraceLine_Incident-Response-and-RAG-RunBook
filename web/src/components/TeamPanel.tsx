import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useWorkspaceData } from "../context/WorkspaceDataContext";
import { api, formatApiError } from "../lib/api";
import { TeamMember } from "../types";
import { ConfirmDialog, Dialog, ErrorNote } from "./Dialog";
import { useToast } from "./Toast";
import { Button, CopyButton, Skeleton } from "./ui";

export const TeamPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { user, activeTeam, signOut, refreshTeamStats } = useAuth();
  const { members, hasLoadedMembers, refreshMembers, removeMemberFromCache } = useWorkspaceData();
  const toast = useToast();
  const [ask, setAsk] = useState<"code" | TeamMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    refreshMembers(true);
  }, [refreshMembers]);

  if (!activeTeam) return null;
  const isLeader = members.some((m) => m.is_current_user && m.role === "leader");

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      if (ask === "code") {
        await api.post("/teams/me/invite-code");
        toast("New invite code made");
      } else if (ask) {
        await api.delete(`/teams/me/members/${ask.user_id}`);
        removeMemberFromCache(ask.user_id);
        toast(`${ask.display_name} removed`);
      }
      await refreshTeamStats();
      setAsk(null);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const closeAsk = () => {
    setAsk(null);
    setError(null);
  };

  return (
    <>
      <Dialog drawer width="max-w-md" title={activeTeam.team_name} subtitle={user?.email} onClose={onClose}>
        <section className="space-y-2">
          <h3 className="font-semibold">Invite someone</h3>
          <p className="text-ink-soft leading-relaxed">Anyone with this code can join and read your runbooks and incidents.</p>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-sunken pl-4 pr-2 py-2">
            <span className="font-mono text-base font-medium">{activeTeam.invite_code}</span>
            <CopyButton text={activeTeam.invite_code} className="hover:bg-surface" />
          </div>
          {isLeader && (
            <Button look="quiet" small className="-ml-3" onClick={() => setAsk("code")}>
              <RefreshCw size={14} aria-hidden /> Make a new code
            </Button>
          )}
        </section>

        <section className="flex-1 min-h-0 flex flex-col">
          <h3 className="font-semibold mb-1">Members</h3>
          <div className="flex-1 overflow-y-auto -mx-4 px-4 sm:-mx-6 sm:px-6">
            {!hasLoadedMembers ? (
              <Skeleton />
            ) : (
              <ul className="divide-y divide-line">
                {members.map((member) => (
                  <li key={member.user_id} className="py-3 flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block font-medium truncate">
                        {member.display_name}
                        {member.is_current_user && <span className="text-ink-faint font-normal"> (you)</span>}
                      </span>
                      <span className="block text-[13px] text-ink-faint truncate">{member.email}</span>
                    </span>
                    {member.role === "leader" ? (
                      <span className="text-[13px] text-ink-soft shrink-0">Leader</span>
                    ) : (
                      isLeader && (
                        <Button small look="quiet" aria-label={`Remove ${member.display_name}`} onClick={() => setAsk(member)}>
                          Remove
                        </Button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        <Button onClick={signOut}>Sign out</Button>
      </Dialog>

      {ask && (
        <ConfirmDialog
          title={ask === "code" ? "Make a new invite code?" : `Remove ${ask.display_name}?`}
          message={
            ask === "code"
              ? "The current code stops working at once. People who already joined stay in the team."
              : `${ask.email} loses access to this team. The invite code also changes, so the old one cannot be used to come back.`
          }
          confirmLabel={ask === "code" ? "Make new code" : "Remove member"}
          danger={ask !== "code"}
          busy={busy}
          error={error}
          onConfirm={confirm}
          onClose={closeAsk}
        />
      )}
      {error && !ask && <ErrorNote>{error}</ErrorNote>}
    </>
  );
};
