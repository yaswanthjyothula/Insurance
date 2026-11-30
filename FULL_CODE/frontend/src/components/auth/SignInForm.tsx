"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import type { AuthUser } from "@/components/auth/session-helpers";
import { validateLogin, type FieldErrors } from "@/components/auth/form-validation";
import { errorMessage } from "@/lib/error-message";
import { useT } from "@/i18n/I18nProvider";
import { TextField } from "@/components/auth/TextField";
import { SubmitButton } from "@/components/auth/SubmitButton";
import { FormAlert } from "@/components/auth/FormAlert";
import { Briefcase, ShieldAlert, Sparkles, User } from "lucide-react";

export function SignInForm({ onSuccess }: { onSuccess: (user: AuthUser) => void }) {
  const { signIn } = useAuth();
  const t = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors<"email" | "password">>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const autofill = (newEmail: string, newPass: string) => {
    setEmail(newEmail);
    setPassword(newPass);
    setErrors({});
    setFormError(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const found = validateLogin({ email, password });
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      onSuccess(await signIn(email.trim(), password));
    } catch (error) {
      setFormError(errorMessage(error, t("auth.signIn.failed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-br from-[#F5F2FD] to-[#EEE9FC] border border-[#D9D3E8] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-bold text-[#7957FF]">
            <Sparkles className="w-3.5 h-3.5 text-[#7957FF]" />
            Quick Mock Autofill
          </span>
          <span className="text-[10px] text-[#868097] font-medium">Click to fill</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => autofill("demo.customer@saffronbank.example", "Password@123")}
            className="flex flex-col items-center justify-center p-2 rounded-xl bg-white border border-[#E3DEEE] hover:border-[#7957FF] hover:bg-[#FAF8FE] text-center transition-all group cursor-pointer shadow-sm"
          >
            <User className="w-4 h-4 text-[#7957FF] mb-1 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold text-[#24212B]">Customer</span>
            <span className="text-[10px] text-[#6F6A7C]">demo.customer</span>
          </button>

          <button
            type="button"
            onClick={() => autofill("ADV-4KKBRK", "Password@123")}
            className="flex flex-col items-center justify-center p-2 rounded-xl bg-white border border-[#E3DEEE] hover:border-[#7957FF] hover:bg-[#FAF8FE] text-center transition-all group cursor-pointer shadow-sm"
          >
            <Briefcase className="w-4 h-4 text-[#0E1330] mb-1 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold text-[#24212B]">Bank Advisor</span>
            <span className="text-[10px] text-[#6F6A7C]">ADV-4KKBRK</span>
          </button>

          <button
            type="button"
            onClick={() => autofill("ADM-0001", "Password@123")}
            className="flex flex-col items-center justify-center p-2 rounded-xl bg-white border border-[#E3DEEE] hover:border-[#7957FF] hover:bg-[#FAF8FE] text-center transition-all group cursor-pointer shadow-sm"
          >
            <ShieldAlert className="w-4 h-4 text-[#3559E0] mb-1 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold text-[#24212B]">Bank Admin</span>
            <span className="text-[10px] text-[#6F6A7C]">ADM-0001</span>
          </button>
        </div>
      </div>

      <TextField
        id="login-email"
        label={t("auth.signIn.idLabel")}
        type="text"
        autoComplete="username"
        placeholder={t("auth.signIn.idPlaceholder")}
        value={email}
        onChange={setEmail}
        error={errors.email}
      />
      <TextField
        id="login-password"
        label={t("auth.signIn.password")}
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={setPassword}
        error={errors.password}
      />
      <FormAlert message={formError} />
      <SubmitButton busy={busy} idleLabel={t("common.signIn")} busyLabel={t("auth.signIn.busy")} />
    </form>
  );
}
