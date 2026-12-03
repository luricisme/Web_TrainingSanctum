"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { buttonDanger, buttonSecondary, formErrorClass } from "@/app/components/ui";

const KEY = ["api-key"] as const;

/**
 * Personal API key: create (replaces the old one), copy once, revoke.
 * Scripts and AI agents send it as `Authorization: Bearer <key>`.
 */
export function ApiKeyControl() {
  const queryClient = useQueryClient();
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => apiFetch<{ hasKey: boolean }>("/api/me/api-key"),
  });

  const create = useMutation({
    mutationFn: () => apiFetch<{ key: string }>("/api/me/api-key", { method: "POST" }),
    onSuccess: ({ key }) => {
      setCreated(key);
      setCopied(false);
      queryClient.setQueryData(KEY, { hasKey: true });
    },
  });

  const revoke = useMutation({
    mutationFn: () => apiFetch<{ hasKey: boolean }>("/api/me/api-key", { method: "DELETE" }),
    onSuccess: (saved) => {
      setCreated(null);
      queryClient.setQueryData(KEY, saved);
    },
  });

  const onCreate = () => {
    if (data?.hasKey && !window.confirm("Replace your API key? The old key stops working.")) return;
    create.mutate();
  };

  const onRevoke = () => {
    if (window.confirm("Revoke your API key? Anything using it stops working.")) revoke.mutate();
  };

  const copy = async () => {
    if (!created) return;
    await navigator.clipboard.writeText(created);
    setCopied(true);
  };

  const busy = create.isPending || revoke.isPending;

  return (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
      <div className="flex gap-2">
        <button type="button" onClick={onCreate} disabled={!data || busy} className={buttonSecondary}>
          {data?.hasKey ? "Replace key" : "Create key"}
        </button>
        {data?.hasKey ? (
          <button type="button" onClick={onRevoke} disabled={busy} className={buttonDanger}>
            Revoke
          </button>
        ) : null}
      </div>
      {created ? (
        <div className="flex w-full flex-col gap-1 sm:max-w-md">
          <label htmlFor="api-key-value" className="text-body-sm text-foreground-secondary">
            Copy it now. It will not be shown again.
          </label>
          <div className="flex gap-2">
            <input
              id="api-key-value"
              readOnly
              value={created}
              onFocus={(event) => event.currentTarget.select()}
              className="min-w-0 flex-1 rounded-md border border-divider bg-elevated px-3 py-1.5 font-mono text-body-sm text-foreground"
            />
            <button type="button" onClick={copy} className={buttonSecondary}>
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-body-sm text-foreground-tertiary">
          {data?.hasKey ? "A key is active." : "No key yet."}
        </p>
      )}
      {create.isError || revoke.isError ? (
        <p role="alert" className={formErrorClass}>
          Could not update your API key. Try again.
        </p>
      ) : null}
    </div>
  );
}
