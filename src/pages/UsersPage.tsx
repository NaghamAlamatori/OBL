import * as React from "react";
import { UsersDirectory } from "@/components/users/UsersDirectory";
import { PageError, PageLoader } from "@/components/ui/PageLoader";
import type { AppUser } from "@/types/database";

export function UsersPage() {
  const [users, setUsers] = React.useState<AppUser[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const controller = new AbortController();
    fetch("/api/users", { cache: "no-store", signal: controller.signal })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error ?? "تعذر تحميل حسابات المستخدمين.");
        setUsers(json.users ?? []);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof Error ? err.message : "تعذر تحميل حسابات المستخدمين."
        );
      });
    return () => controller.abort();
  }, []);

  if (error) return <PageError message={error} />;
  if (!users) return <PageLoader message="جاري تحميل قائمة المستخدمين..." />;

  return <UsersDirectory initialUsers={users} />;
}
