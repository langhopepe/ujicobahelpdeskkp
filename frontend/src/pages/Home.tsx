import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  IdCard,
  LifeBuoy,
  Loader2,
  Mail,
  Send,
} from "lucide-react";

import {
  submitPengaduan,
  extractApiError,
  type SubmitPengaduanResponse,
} from "../lib/api";

type Status = "idle" | "loading" | "success" | "error";

interface FormValues {
  email: string;
  identityNumber: string;
  issueDescription: string;
}

const initialValues: FormValues = {
  email: "",
  identityNumber: "",
  issueDescription: "",
};

export default function Home() {
  const [values, setValues] = useState<FormValues>(initialValues);
  const [status, setStatus] = useState<Status>("idle");
  const [result, setResult] = useState<SubmitPengaduanResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  const handleChange = (
    field: keyof FormValues,
    value: string,
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (
      !values.email.trim() ||
      !values.identityNumber.trim() ||
      !values.issueDescription.trim()
    ) {
      setStatus("error");
      setErrorMessage("Semua field wajib diisi.");
      return;
    }

    setStatus("loading");
    setErrorMessage("");

    try {
      const data = await submitPengaduan({
        email: values.email.trim(),
        identity_number: values.identityNumber.trim(),
        issue_description: values.issueDescription.trim(),
      });
      setResult(data);
      setStatus("success");
    } catch (err) {
      setResult(null);
      setErrorMessage(extractApiError(err));
      setStatus("error");
    }
  };

  const resetForm = () => {
    setValues(initialValues);
    setResult(null);
    setStatus("idle");
    setErrorMessage("");
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-50 via-white to-indigo-100 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-sky-600 text-white shadow-lg shadow-sky-600/30 mb-4">
            <LifeBuoy className="w-8 h-8" />
          </div>
          <h1 className="text-3xl font-bold text-slate-900">
            Helpdesk Pengaduan
          </h1>
          <p className="mt-2 text-slate-500">
            Laporkan kendala Anda — tiket otomatis dikirim melalui email.
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl shadow-slate-200/60 border border-slate-100 p-6 sm:p-8">
          {status === "success" && result ? (
            <SuccessPanel result={result} onReset={resetForm} />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {status === "error" && (
                <div className="flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Pengaduan gagal dikirim</p>
                    <p>{errorMessage}</p>
                  </div>
                </div>
              )}

              <Field
                label="Email"
                hint="Email terdaftar Anda"
                icon={<Mail className="w-5 h-5" />}
              >
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="nama@email.com"
                  value={values.email}
                  onChange={(e) => handleChange("email", e.target.value)}
                  className={inputClass}
                />
              </Field>

              <Field
                label="NIM / ID"
                hint="Nomor identitas terdaftar"
                icon={<IdCard className="w-5 h-5" />}
              >
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Contoh: 2023010001"
                  value={values.identityNumber}
                  onChange={(e) => handleChange("identityNumber", e.target.value)}
                  className={inputClass}
                />
              </Field>

              <Field
                label="Deskripsi Pengaduan"
                hint="Jelaskan kendala yang Anda alami"
                icon={<FileText className="w-5 h-5" />}
              >
                <textarea
                  rows={5}
                  placeholder="Ceritakan masalahnya secara jelas..."
                  value={values.issueDescription}
                  onChange={(e) =>
                    handleChange("issueDescription", e.target.value)
                  }
                  className={`${inputClass} resize-none`}
                />
              </Field>

              <button
                type="submit"
                disabled={status === "loading"}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-sky-600/25 transition hover:bg-sky-700 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {status === "loading" ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
                {status === "loading" ? "Mengirim..." : "Kirim Pengaduan"}
              </button>
            </form>
          )}
        </div>

        <p className="mt-5 text-center text-sm text-slate-500">
          Untuk petugas helpdesk:{" "}
          <Link
            to="/dashboard"
            className="font-medium text-sky-600 hover:text-sky-700"
          >
            buka Dashboard Agent
          </Link>{" "}
          ·{" "}
          <Link
            to="/admin"
            className="font-medium text-sky-600 hover:text-sky-700"
          >
            lihat Ringkasan Admin
          </Link>
        </p>
      </div>
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-slate-300 bg-slate-50 pl-11 pr-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/30";

function Field({
  label,
  hint,
  icon,
  children,
}: {
  label: string;
  hint: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <span className="text-xs text-slate-400">{hint}</span>
      </span>
      <span className="relative block">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
          {icon}
        </span>
        {children}
      </span>
    </label>
  );
}

function emailReasonShort(reason: string): string {
  const firstLine = reason.split("\n")[0].trim();
  return firstLine.length > 90 ? `${firstLine.slice(0, 87)}...` : firstLine;
}

function SuccessPanel({
  result,
  onReset,
}: {
  result: SubmitPengaduanResponse;
  onReset: () => void;
}) {
  return (
    <div className="text-center">
      <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-100 text-emerald-600 mb-4">
        <CheckCircle2 className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-slate-900">Pengaduan Terkirim!</h2>
      <p className="mt-2 text-sm text-slate-500">{result.message}</p>

      <div className="mt-5 rounded-xl bg-slate-50 border border-slate-200 p-4 text-left">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
          Token Tiket
        </p>
        <p className="mt-1 font-mono text-sm text-slate-800 break-all">
          {result.ticket.token}
        </p>
        <div className="mt-3 flex flex-col gap-2">
          <a
            href={result.ticket.link}
            className="inline-flex items-center justify-center rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-700"
          >
            Buka Tiket Saya
          </a>
          <span className="text-xs text-slate-400 text-center">
            {result.email.sent
              ? "Link juga telah dikirim ke email Anda."
              : result.email.reason
                ? `Email gagal terkirim: ${emailReasonShort(result.email.reason)} — gunakan link di atas.`
                : "Email tidak terkirim, gunakan link di atas."}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={onReset}
        className="mt-5 text-sm font-medium text-sky-600 hover:text-sky-700"
      >
        Buat pengaduan lain
      </button>
    </div>
  );
}