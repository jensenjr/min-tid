import { useState, useEffect } from "react";
import { APP_NAME } from "../lib/brand";
import { syncChangeSecret, syncSendPhoneCode, syncVerifyPhone, SYNC_PHONE_KEY } from "../lib/sync";
import { explainSyncError, type SyncFailure } from "../lib/syncDiagnostics";
import { useDebugMode } from "../lib/debugMode";
import SyncDebugPanel from "./SyncDebugPanel";
import { Ico } from "./icons";

export type SettingsResult = {
  name: string;
  department?: string;
};

export default function SettingsModal({
  open,
  initialName,
  initialDepartment,
  syncToken,
  syncStatus,
  syncedAt,
  syncFailure,
  syncErrorLog,
  openSyncHelp,
  dirty,
  onClose,
  onSave,
  onSetupSync,
  onPullNow,
  onDisconnectSync,
  onDeleteSyncAccount,
  onOpenAutomation,
  onRecreateSync,
  syncRev = null,
  demo = false,
}: {
  open: boolean;
  initialName: string;
  initialDepartment?: string;
  syncToken: string | null;
  syncStatus: "idle" | "syncing" | "pulling" | "ok" | "error";
  syncedAt: number | null;
  syncFailure: SyncFailure | null;
  syncErrorLog: SyncFailure[];
  /** Opened straight from the red banner — expand the help panel immediately. */
  openSyncHelp?: boolean;
  /** There are local changes the server hasn't got yet. */
  dirty?: boolean;
  onClose: () => void;
  onSave: (r: SettingsResult) => void;
  onSetupSync: () => void;
  onPullNow: () => void;
  onDisconnectSync: () => void;
  onDeleteSyncAccount: () => void;
  onOpenAutomation: () => void;
  /** The account is gone from the server (404): drop the dead session and set sync up again. */
  onRecreateSync?: () => void;
  /** Last server revision this device has seen (debug panel). */
  syncRev?: number | null;
  /** Demo mode: never touch the sync keys in localStorage. */
  demo?: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [department, setDepartment] = useState(initialDepartment ?? "");
  const [nameErr, setNameErr] = useState("");

  // Sync account management
  const [syncUsername, setSyncUsername] = useState<string | null>(null);
  const [syncPhone, setSyncPhone] = useState<string | null>(null);

  // PIN change panel
  const [showPin, setShowPin] = useState(false);
  const [newSecret, setNewSecret] = useState("");
  const [confirmSec, setConfirmSec] = useState("");
  const [pinLoading, setPinLoading] = useState(false);
  const [pinErr, setPinErr] = useState("");
  const [pinDone, setPinDone] = useState(false);

  // Phone panel  "idle" | "enter" | "code" | "done"
  const [phoneStep, setPhoneStep] = useState<"idle" | "enter" | "code" | "done">("idle");
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [phoneErr, setPhoneErr] = useState("");

  // "Radera konto" needs a second tap — it wipes the server copy for every device.
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Sync troubleshooting panel (the "Läs mer" target from the red banner).
  const [showSyncHelp, setShowSyncHelp] = useState(false);
  // "Felsökningsläge": device-local, reveals HTTP codes, session/key state and the report.
  const [debugMode, setDebugMode] = useDebugMode();

  useEffect(() => {
    if (open) {
      setName(initialName);
      setDepartment(initialDepartment ?? "");
      setNameErr("");
      setSyncUsername(demo ? null : localStorage.getItem("sync_username"));
      setSyncPhone(demo ? null : localStorage.getItem(SYNC_PHONE_KEY));
      setShowPin(false);
      setNewSecret("");
      setConfirmSec("");
      setPinLoading(false);
      setPinErr("");
      setPinDone(false);
      setPhoneStep("idle");
      setPhoneInput("");
      setPhoneCode("");
      setPhoneLoading(false);
      setPhoneErr("");
      setConfirmDelete(false);
      setShowSyncHelp(!!openSyncHelp);
      if (openSyncHelp) {
        // Opened from the red banner — put the explanation on screen, not below the fold.
        setTimeout(
          () => document.getElementById("sync-help")?.scrollIntoView({ block: "center" }),
          60,
        );
      }
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const explain = explainSyncError(syncFailure);
  const hasFailure = !!syncFailure;

  function handleSave() {
    if (!name.trim()) {
      setNameErr("Namn krävs.");
      return;
    }
    onSave({ name: name.trim(), department: department.trim() || undefined });
  }

  async function handlePinSave() {
    if (newSecret.length < 6) {
      setPinErr("Minst 6 tecken.");
      return;
    }
    if (newSecret !== confirmSec) {
      setPinErr("Koderna matchar inte.");
      return;
    }
    if (!syncToken) return;
    setPinLoading(true);
    setPinErr("");
    try {
      await syncChangeSecret(syncToken, newSecret);
      setPinDone(true);
      setShowPin(false);
      setNewSecret("");
      setConfirmSec("");
    } catch (e) {
      setPinErr((e as Error).message);
    } finally {
      setPinLoading(false);
    }
  }

  async function handlePhoneSend() {
    const phone = phoneInput.trim();
    if (!phone) {
      setPhoneErr("Ange ditt mobilnummer.");
      return;
    }
    if (!syncToken) return;
    setPhoneLoading(true);
    setPhoneErr("");
    try {
      await syncSendPhoneCode(syncToken, phone);
      setPhoneStep("code");
    } catch (e) {
      setPhoneErr((e as Error).message);
    } finally {
      setPhoneLoading(false);
    }
  }

  async function handlePhoneVerify() {
    const code = phoneCode.trim();
    if (code.length !== 6) {
      setPhoneErr("Koden är 6 siffror.");
      return;
    }
    if (!syncToken) return;
    setPhoneLoading(true);
    setPhoneErr("");
    try {
      await syncVerifyPhone(syncToken, phoneInput.trim(), code);
      // Normalize + save locally
      const normalized = phoneInput.trim().replace(/\D/g, "");
      const e164 = normalized.startsWith("46")
        ? "+" + normalized
        : normalized.startsWith("0")
          ? "+46" + normalized.slice(1)
          : "+" + normalized;
      localStorage.setItem(SYNC_PHONE_KEY, e164);
      setSyncPhone(e164);
      setPhoneStep("done");
    } catch (e) {
      setPhoneErr((e as Error).message);
    } finally {
      setPhoneLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-6"
      style={{ background: "var(--pc-overlay)", animation: "pcOverlay 0.25s ease" }}
      onClick={onClose}
    >
      <div
        className="pc-sheet bg-pc-surface w-full max-w-[480px] md:max-w-[560px] rounded-t-[24px] md:rounded-[24px] px-5 pt-6 overflow-y-auto"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 28px)",
          animation: "pcSheet 0.32s cubic-bezier(0.32,0.72,0,1)",
          maxHeight: "92dvh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-pc-line rounded-full mx-auto md:hidden mb-5" />

        <div className="font-extrabold text-[22px] tracking-tight mb-1">Inställningar</div>
        <div className="text-[13px] text-pc-muted mb-6">Ändra namn och avdelning.</div>

        <SLabel>
          Namn <span className="text-pc-orange">*</span>
        </SLabel>
        <input
          type="text"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameErr("");
          }}
          style={INPUT}
          placeholder="Ditt namn"
        />
        {nameErr && <p className="text-red-500 text-[13px] mb-3 font-semibold">{nameErr}</p>}

        <SLabel>
          Avdelning{" "}
          <span className="text-pc-muted font-medium normal-case tracking-normal">(valfri)</span>
        </SLabel>
        <input
          type="text"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          style={INPUT}
          placeholder="t.ex. Lager, Kontor…"
        />

        <label className="flex items-center gap-3 rounded-[14px] border border-(--pc-line) bg-(--pc-apricot) px-4 py-3 mb-4 cursor-pointer">
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-bold text-(--pc-ink)">Felsökningsläge</div>
            <div className="text-[11px] text-(--pc-taupe) font-medium">
              Visar teknisk info om synken och felrapport. Gäller bara den här enheten.
            </div>
          </div>
          <input
            type="checkbox"
            role="switch"
            aria-label="Felsökningsläge"
            checked={debugMode}
            onChange={(e) => setDebugMode(e.target.checked)}
            className="w-5 h-5 accent-(--pc-orange) shrink-0"
          />
        </label>

        {/* Automation */}
        <div className="text-[12px] font-semibold text-pc-muted mb-2 mt-2">Automatisering</div>
        <button
          onClick={onOpenAutomation}
          style={{
            width: "100%",
            padding: "13px 16px",
            borderRadius: "14px",
            border: "1.5px solid var(--pc-line)",
            fontSize: "14px",
            outline: "none",
            background: "var(--pc-apricot)",
            fontWeight: 600,
            color: "var(--pc-ink)",
            marginBottom: "16px",
            boxSizing: "border-box",
            textAlign: "left",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <span className="text-pc-orange-deep">
            <Ico name="bolt" className="w-5 h-5" />
          </span>
          <div>
            <div className="font-bold text-[13px]">Automatisera in/ut-checkning</div>
            <div className="text-[11px] text-(--pc-taupe) font-medium">
              QR-koder, NFC-taggar och WiFi via Genvägar
            </div>
          </div>
        </button>

        {/* Sync */}
        <div className="text-[12px] font-semibold text-pc-muted mb-2">Synkronisering</div>
        {syncToken ? (
          <>
            {/* Status card */}
            <div className="bg-(--pc-apricot) border border-(--pc-line) rounded-[16px] px-4 py-3 mb-3 flex items-center gap-3">
              <span className="text-[20px] leading-none shrink-0">
                <Ico
                  name={
                    syncStatus === "syncing" || syncStatus === "pulling"
                      ? "loader"
                      : syncStatus === "error"
                        ? "alert"
                        : "cloud"
                  }
                />
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-[13px] font-bold text-(--pc-ink) leading-tight">
                  {syncStatus === "pulling"
                    ? "Hämtar från molnet…"
                    : syncStatus === "syncing"
                      ? "Synkroniserar…"
                      : syncStatus === "error"
                        ? "Synken fungerar inte"
                        : syncedAt
                          ? `Synkat ${new Date(syncedAt).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" })}`
                          : "Synkronisering aktiv"}
                </div>
                {syncUsername && (
                  <div className="text-[11px] text-(--pc-taupe) mt-0.5 font-semibold">
                    Inloggad som: <span className="text-(--pc-orange)">@{syncUsername}</span>
                  </div>
                )}
                {syncStatus === "error" && syncFailure && (
                  <div className="text-[11px] text-red-600 mt-0.5 font-semibold">
                    Se rutan nedan ↓
                  </div>
                )}
              </div>
              <button
                onClick={onPullNow}
                disabled={syncStatus === "pulling"}
                className="shrink-0 text-[11px] font-bold text-(--pc-orange) underline"
              >
                Hämta nu
              </button>
            </div>

            <p className="text-[11px] text-(--pc-taupe) mb-3 leading-relaxed">
              Data hämtas automatiskt när appen öppnas eller tas fram igen. Tryck{" "}
              <span className="font-bold">Hämta nu</span> om du precis stämplat på en annan enhet.
            </p>

            {/* Troubleshooting — expanded automatically when opened from the red banner */}
            {hasFailure && (
              <div
                id="sync-help"
                className="rounded-[16px] mb-3 overflow-hidden"
                style={{
                  background: "var(--pc-danger-bg)",
                  border: "1.5px solid var(--pc-danger-line)",
                }}
              >
                <button
                  onClick={() => setShowSyncHelp((v) => !v)}
                  className="w-full px-4 py-3 flex items-center gap-2 text-left"
                >
                  <span className="text-[16px]">
                    <Ico name="alert" />
                  </span>
                  <div className="flex-1">
                    <div
                      className="text-[13px] font-extrabold"
                      style={{ color: "var(--pc-danger)" }}
                    >
                      {explain.headline}
                    </div>
                    <div
                      className="text-[11px] font-semibold"
                      style={{ color: "var(--pc-danger-ink)" }}
                    >
                      Senast{" "}
                      {new Date(syncFailure!.at).toLocaleTimeString("sv-SE", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {debugMode &&
                        (syncFailure!.status > 0
                          ? ` · HTTP ${syncFailure!.status}`
                          : " · ingen kontakt")}
                    </div>
                  </div>
                  <span className="text-[11px] font-bold" style={{ color: "var(--pc-danger)" }}>
                    {showSyncHelp ? "↑" : "↓"}
                  </span>
                </button>

                {showSyncHelp && (
                  <div className="px-4 pb-4">
                    <p
                      className="text-[12px] leading-relaxed mb-3"
                      style={{ color: "var(--pc-danger-ink)" }}
                    >
                      {explain.cause}
                    </p>

                    <div
                      className="text-[12px] font-semibold mb-1.5"
                      style={{ color: "var(--pc-danger)" }}
                    >
                      Så löser du det
                    </div>
                    <ol className="mb-3 space-y-1.5">
                      {explain.fixes.map((f, i) => (
                        <li
                          key={i}
                          className="flex gap-2 text-[12px] leading-snug"
                          style={{ color: "var(--pc-danger-ink)" }}
                        >
                          <span className="font-extrabold shrink-0">{i + 1}.</span>
                          <span>{f}</span>
                        </li>
                      ))}
                    </ol>

                    <div
                      className="rounded-[12px] px-3 py-2 mb-3"
                      style={{
                        background: "var(--pc-surface)",
                        border: "1px solid var(--pc-danger-line)",
                      }}
                    >
                      <div
                        className="text-[11px] font-semibold"
                        style={{ color: "var(--pc-danger-ink)" }}
                      >
                        {dirty
                          ? "Du har ändringar som ännu inte nått molnet. De ligger kvar på enheten och laddas upp automatiskt så fort synken fungerar igen."
                          : "Allt du stämplat finns sparat på enheten. Inget går förlorat."}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={onPullNow}
                        disabled={syncStatus === "pulling"}
                        style={{
                          padding: "11px",
                          borderRadius: "12px",
                          background: "var(--pc-surface)",
                          border: "1.5px solid var(--pc-danger-line)",
                          fontWeight: 700,
                          fontSize: "13px",
                          color: "var(--pc-danger)",
                        }}
                      >
                        Försök igen
                      </button>
                      {explain.recreate ? (
                        <button
                          onClick={onRecreateSync ?? onSetupSync}
                          className="py-[11px] rounded-[12px] bg-(--pc-danger) text-white text-[13px] font-bold"
                        >
                          Aktivera synk igen
                        </button>
                      ) : explain.relogin ? (
                        <button
                          onClick={onSetupSync}
                          className="py-[11px] rounded-[12px] bg-(--pc-danger) text-white text-[13px] font-bold"
                        >
                          Logga in igen
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            setDebugMode(true);
                            setTimeout(
                              () =>
                                document
                                  .getElementById("sync-debug")
                                  ?.scrollIntoView({ block: "center" }),
                              60,
                            );
                          }}
                          className="py-[11px] rounded-[12px] bg-pc-surface text-[13px] font-bold"
                          style={{
                            border: "1.5px solid var(--pc-danger-line)",
                            color: "var(--pc-danger)",
                          }}
                        >
                          Visa detaljer
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {debugMode && !demo && (
              <SyncDebugPanel
                token={syncToken}
                username={syncUsername}
                syncStatus={syncStatus}
                syncedAt={syncedAt}
                syncRev={syncRev}
                dirty={!!dirty}
                failure={syncFailure}
                log={syncErrorLog}
                onPullNow={onPullNow}
              />
            )}

            {/* PIN done banner */}
            {pinDone && (
              <div className="bg-green-50 border border-green-200 rounded-[14px] px-4 py-2.5 mb-3 flex items-center gap-2">
                <span className="text-[16px] text-green-600">
                  <Ico name="checkCircle" />
                </span>
                <span className="text-[12px] font-semibold text-green-800">
                  Synk-koden uppdaterad.
                </span>
              </div>
            )}

            {/* PIN change */}
            <button
              onClick={() => {
                setShowPin((v) => !v);
                setPinErr("");
                setPinDone(false);
                setNewSecret("");
                setConfirmSec("");
              }}
              style={{
                width: "100%",
                padding: "13px 16px",
                borderRadius: "14px",
                border: "1.5px solid var(--pc-line)",
                fontSize: "14px",
                outline: "none",
                background: showPin ? "var(--pc-surface)" : "var(--pc-apricot)",
                fontWeight: 600,
                color: "var(--pc-ink)",
                marginBottom: showPin ? "0" : "10px",
                boxSizing: "border-box",
                textAlign: "left",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <span>
                <Ico name="key" />
              </span>
              <div className="flex-1">
                <div className="font-bold text-[13px]">Byt synk-kod</div>
                <div className="text-[11px] text-(--pc-taupe) font-medium">
                  Välj en ny hemlig kod
                </div>
              </div>
              <span className="text-[11px] text-(--pc-taupe)">{showPin ? "↑" : "↓"}</span>
            </button>

            {showPin && (
              <div className="border border-(--pc-line) border-t-0 rounded-b-[14px] px-4 py-4 mb-3 bg-pc-surface">
                <input
                  type="password"
                  value={newSecret}
                  onChange={(e) => {
                    setNewSecret(e.target.value);
                    setPinErr("");
                  }}
                  style={{ ...INPUT, marginBottom: "8px" }}
                  placeholder="Ny synk-kod (minst 6 tecken)"
                />
                <input
                  type="password"
                  value={confirmSec}
                  onChange={(e) => {
                    setConfirmSec(e.target.value);
                    setPinErr("");
                  }}
                  style={{ ...INPUT, marginBottom: pinErr ? "4px" : "12px" }}
                  placeholder="Bekräfta ny synk-kod"
                />
                {pinErr && <p className="text-red-500 text-[12px] mb-3 font-semibold">{pinErr}</p>}
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setShowPin(false);
                      setNewSecret("");
                      setConfirmSec("");
                      setPinErr("");
                    }}
                    style={{
                      flex: 1,
                      padding: "11px",
                      borderRadius: "12px",
                      background: "var(--pc-apricot)",
                      border: "1.5px solid var(--pc-line)",
                      fontWeight: 700,
                      fontSize: "13px",
                      color: "var(--pc-ink)",
                    }}
                  >
                    Avbryt
                  </button>
                  <button
                    onClick={handlePinSave}
                    disabled={pinLoading}
                    style={{
                      flex: 1,
                      padding: "11px",
                      borderRadius: "12px",
                      background: pinLoading ? "var(--pc-line-2)" : "var(--pc-orange)",
                      color: pinLoading ? "var(--pc-sand)" : "white",
                      fontWeight: 700,
                      fontSize: "13px",
                    }}
                  >
                    {pinLoading ? "Sparar…" : "Spara"}
                  </button>
                </div>
              </div>
            )}

            {/* Phone recovery */}
            <div className="border border-(--pc-line) rounded-[14px] px-4 py-3 mb-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[16px]">
                  <Ico name="mobile" />
                </span>
                <div className="font-bold text-[13px] text-(--pc-ink)">Återhämtningsnummer</div>
              </div>
              {phoneStep === "idle" && (
                <>
                  <div className="text-[12px] text-(--pc-taupe) mb-2">
                    {syncPhone ? (
                      <>
                        Nummer: <span className="font-semibold text-(--pc-ink)">{syncPhone}</span>
                      </>
                    ) : (
                      "Inget nummer kopplat. Lägg till för att kunna återhämta ditt konto via SMS."
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setPhoneStep("enter");
                      setPhoneErr("");
                      setPhoneInput("");
                    }}
                    className="text-[12px] font-bold text-(--pc-orange) underline"
                  >
                    {syncPhone ? "Ändra nummer" : "Lägg till nummer"}
                  </button>
                </>
              )}
              {phoneStep === "enter" && (
                <>
                  <p className="text-[12px] text-(--pc-taupe) mb-2">
                    Ange ditt mobilnummer för att få en verifieringskod via SMS.
                  </p>
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      setPhoneErr("");
                    }}
                    style={{ ...INPUT, marginBottom: phoneErr ? "4px" : "10px" }}
                    placeholder="t.ex. 0701234567"
                  />
                  {phoneErr && (
                    <p className="text-red-500 text-[12px] mb-2 font-semibold">{phoneErr}</p>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setPhoneStep("idle");
                        setPhoneErr("");
                      }}
                      style={{
                        flex: 1,
                        padding: "10px",
                        borderRadius: "12px",
                        background: "var(--pc-apricot)",
                        border: "1.5px solid var(--pc-line)",
                        fontWeight: 700,
                        fontSize: "13px",
                        color: "var(--pc-ink)",
                      }}
                    >
                      Avbryt
                    </button>
                    <button
                      onClick={handlePhoneSend}
                      disabled={phoneLoading}
                      style={{
                        flex: 1,
                        padding: "10px",
                        borderRadius: "12px",
                        background: phoneLoading ? "var(--pc-line-2)" : "var(--pc-orange)",
                        color: phoneLoading ? "var(--pc-sand)" : "white",
                        fontWeight: 700,
                        fontSize: "13px",
                      }}
                    >
                      {phoneLoading ? "Skickar…" : "Skicka kod"}
                    </button>
                  </div>
                </>
              )}
              {phoneStep === "code" && (
                <>
                  <p className="text-[12px] text-(--pc-taupe) mb-2">
                    En 6-siffrig kod skickades till{" "}
                    <span className="font-semibold">{phoneInput}</span>.
                  </p>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={phoneCode}
                    onChange={(e) => {
                      setPhoneCode(e.target.value.replace(/\D/g, ""));
                      setPhoneErr("");
                    }}
                    style={{
                      ...INPUT,
                      letterSpacing: "0.25em",
                      marginBottom: phoneErr ? "4px" : "10px",
                    }}
                    placeholder="123456"
                  />
                  {phoneErr && (
                    <p className="text-red-500 text-[12px] mb-2 font-semibold">{phoneErr}</p>
                  )}
                  <div className="flex gap-2">
                    <button
                      onClick={() => {
                        setPhoneStep("enter");
                        setPhoneCode("");
                        setPhoneErr("");
                      }}
                      style={{
                        flex: 1,
                        padding: "10px",
                        borderRadius: "12px",
                        background: "var(--pc-apricot)",
                        border: "1.5px solid var(--pc-line)",
                        fontWeight: 700,
                        fontSize: "13px",
                        color: "var(--pc-ink)",
                      }}
                    >
                      ← Tillbaka
                    </button>
                    <button
                      onClick={handlePhoneVerify}
                      disabled={phoneLoading}
                      style={{
                        flex: 1,
                        padding: "10px",
                        borderRadius: "12px",
                        background: phoneLoading ? "var(--pc-line-2)" : "var(--pc-orange)",
                        color: phoneLoading ? "var(--pc-sand)" : "white",
                        fontWeight: 700,
                        fontSize: "13px",
                      }}
                    >
                      {phoneLoading ? "Verifierar…" : "Bekräfta"}
                    </button>
                  </div>
                </>
              )}
              {phoneStep === "done" && (
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[16px] text-green-600">
                    <Ico name="checkCircle" />
                  </span>
                  <span className="text-[12px] font-semibold text-green-800">
                    Nummer sparat ({syncPhone}).
                  </span>
                </div>
              )}
            </div>

            {/* Leaving sync — two clearly separated levels */}
            <div className="flex items-center justify-between gap-3 mb-4">
              <button
                onClick={onDisconnectSync}
                className="text-[12px] font-semibold text-(--pc-taupe) underline"
              >
                Koppla från här
              </button>
              <button
                onClick={() => {
                  if (confirmDelete) {
                    setConfirmDelete(false);
                    onDeleteSyncAccount();
                  } else setConfirmDelete(true);
                }}
                className={`text-[12px] font-semibold underline ${confirmDelete ? "text-red-600" : "text-(--pc-taupe)"}`}
              >
                {confirmDelete ? "Tryck igen för att radera kontot" : "Radera synk-konto"}
              </button>
            </div>
            <p className="text-[11px] text-(--pc-taupe) mb-4 leading-relaxed">
              <span className="font-bold">Koppla från här</span> stänger bara av synk på den här
              enheten — kontot och dina data ligger kvar i molnet och du kan logga in igen.{" "}
              <span className="font-bold">Radera synk-konto</span> tar bort kontot och molnkopian
              för alla enheter.
            </p>
          </>
        ) : demo ? (
          <p className="text-[12px] text-(--pc-taupe) mb-4 leading-relaxed">
            Synk är avstängd i demoläget. Avsluta demon för att slå på krypterad synk.
          </p>
        ) : (
          <button
            onClick={onSetupSync}
            style={{
              width: "100%",
              padding: "13px 16px",
              borderRadius: "14px",
              border: "1.5px solid var(--pc-line)",
              fontSize: "14px",
              outline: "none",
              background: "var(--pc-apricot)",
              fontWeight: 600,
              color: "var(--pc-ink)",
              marginBottom: "16px",
              boxSizing: "border-box",
              textAlign: "left",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <span>
              <Ico name="cloud" />
            </span>
            <div>
              <div className="font-bold text-[13px]">Aktivera synkronisering</div>
              <div className="text-[11px] text-(--pc-taupe) font-medium">
                Synka data mellan dina enheter
              </div>
            </div>
          </button>
        )}

        {/* Actions */}
        <div className="grid grid-cols-2 gap-3 mt-4">
          <button
            onClick={onClose}
            style={{
              padding: "15px",
              borderRadius: "16px",
              background: "var(--pc-apricot)",
              border: "1.5px solid var(--pc-line)",
              fontWeight: 700,
              fontSize: "15px",
              color: "var(--pc-ink)",
            }}
          >
            Avbryt
          </button>
          <button
            onClick={handleSave}
            style={{
              padding: "15px",
              borderRadius: "16px",
              background: "var(--pc-orange)",
              color: "white",
              fontWeight: 700,
              fontSize: "15px",
              boxShadow: "none",
            }}
          >
            Spara
          </button>
        </div>

        <div className="text-center text-[11px] text-pc-muted mt-5 font-medium">
          {APP_NAME} v{__APP_VERSION__}
        </div>
      </div>
    </div>
  );
}

function SLabel({ children }: { children: React.ReactNode }) {
  return <div className="text-[12px] font-semibold text-pc-muted mb-2">{children}</div>;
}

const INPUT: React.CSSProperties = {
  width: "100%",
  padding: "13px 16px",
  borderRadius: "14px",
  border: "1.5px solid var(--pc-line)",
  fontSize: "15px",
  outline: "none",
  background: "var(--pc-apricot)",
  fontWeight: 600,
  color: "var(--pc-ink)",
  marginBottom: "16px",
  boxSizing: "border-box",
};
