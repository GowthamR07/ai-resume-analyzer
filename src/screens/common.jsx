import { useState } from "react";
import { COLORS } from "../theme";
import { Icon, Btn } from "../ui";




export const Card = ({ children, style = {} }) => (
  <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 16, padding: 24, ...style }}>{children}</div>
);

export const ErrorBanner = ({ message, onClose }) =>
  message ? (
    <div role="alert" style={{ marginBottom: 16, background: COLORS.redDim, border: `1px solid ${COLORS.red}40`, borderRadius: 12, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center" }}>
      <Icon name="close" size={15} color={COLORS.red} />
      <span style={{ fontSize: 13, color: COLORS.textPrimary, flex: 1 }}>{message}</span>
      {onClose && <button onClick={onClose} style={{ background: "none", border: "none", color: COLORS.textSecondary, cursor: "pointer", fontSize: 12 }}>Dismiss</button>}
    </div>
  ) : null;

export const EmptyState = ({ icon, title, text, action }) => (
  <div style={{ background: COLORS.bgCard, border: `1px solid ${COLORS.border}`, borderRadius: 20, padding: 56, textAlign: "center" }}>
    <div style={{ width: 64, height: 64, borderRadius: 18, background: COLORS.accentDim, display: "inline-flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
      <Icon name={icon} size={28} color={COLORS.accent} />
    </div>
    <div style={{ fontSize: 16, fontWeight: 600, color: COLORS.textPrimary, marginBottom: 8 }}>{title}</div>
    <div style={{ fontSize: 13, color: COLORS.textSecondary, marginBottom: action ? 24 : 0 }}>{text}</div>
    {action}
  </div>
);

/** Two-step delete: first click arms it, second click confirms. Avoids blocking window.confirm dialogs. */
export const ConfirmDelete = ({ label = "Delete", confirmLabel = "Confirm delete", onConfirm, disabled }) => {
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return <Btn variant="ghost" disabled={disabled} onClick={() => setArmed(true)} style={{ padding: "6px 12px", fontSize: 12, color: COLORS.red }}>{label}</Btn>;
  }
  return (
    <span style={{ display: "inline-flex", gap: 6 }}>
      <Btn variant="primary" disabled={disabled} onClick={() => { setArmed(false); onConfirm(); }} style={{ padding: "6px 12px", fontSize: 12, background: COLORS.red }}>{confirmLabel}</Btn>
      <Btn variant="ghost" onClick={() => setArmed(false)} style={{ padding: "6px 12px", fontSize: 12 }}>Cancel</Btn>
    </span>
  );
};


