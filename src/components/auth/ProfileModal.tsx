import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { X, User, Building2, Mail, LogOut, Save, CheckCircle2, AlertTriangle } from 'lucide-react';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose }) => {
  const { user, profile, updateProfile, signOut } = useAuth();

  const [fullName, setFullName] = useState('');
  const [organization, setOrganization] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen && profile) {
      setFullName(profile.full_name || '');
      setOrganization(profile.organization || '');
      setStatusMsg(null);
    }
  }, [isOpen, profile]);

  if (!isOpen || !user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const { error } = await updateProfile({
        full_name: fullName.trim() || null,
        organization: organization.trim() || null,
      });
      if (error) {
        setStatusMsg({ type: 'error', text: error });
      } else {
        setStatusMsg({ type: 'success', text: 'Profile saved successfully.' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    onClose();
    await signOut();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 font-mono">
      <div className="bg-surface-container-low border border-outline-variant/50 rounded-xl p-6 max-w-md w-full shadow-2xl space-y-5">
        <div className="flex justify-between items-center border-b border-outline-variant/30 pb-3">
          <div className="flex items-center gap-2 text-secondary-fixed">
            <User className="w-5 h-5" />
            <h3 className="text-base font-bold uppercase tracking-wider text-on-surface">
              Engineer Profile
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-on-surface-variant hover:text-on-surface cursor-pointer"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="bg-surface-container p-3 rounded-lg border border-outline-variant/25 flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-secondary-fixed shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] text-on-surface-variant">Signed-in Email</div>
              <div className="font-bold text-on-surface truncate">{user.email}</div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-on-surface-variant block font-medium">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your name"
              className="w-full bg-surface-container-highest text-on-surface px-3 py-2 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-on-surface-variant flex items-center gap-1.5 font-medium">
              <Building2 className="w-3.5 h-3.5" /> Organization / Team
            </label>
            <input
              type="text"
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="e.g. EV Powertrain & Chassis Team"
              className="w-full bg-surface-container-highest text-on-surface px-3 py-2 rounded-lg border border-outline-variant/40 focus:border-secondary-fixed outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-on-surface-variant block font-medium">Assigned Role (Read-Only)</label>
            <div className="w-full bg-surface-container text-secondary-fixed px-3 py-2 rounded-lg border border-outline-variant/30 uppercase font-semibold">
              {profile?.role || 'engineer'}
            </div>
          </div>

          {statusMsg && (
            <div
              className={`p-2.5 rounded-lg border text-xs font-sans flex items-center gap-2 ${
                statusMsg.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                  : 'bg-error-container/50 border-error/50 text-on-error-container'
              }`}
            >
              {statusMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/25">
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3.5 py-2 bg-error-container/70 text-on-error-container hover:bg-error-container rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 bg-surface-container-highest text-on-surface hover:bg-surface-bright rounded-lg text-xs transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 bg-secondary-container text-on-secondary-container hover:brightness-110 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Profile'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
