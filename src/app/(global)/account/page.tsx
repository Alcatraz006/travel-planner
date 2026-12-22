import { AuthPreview } from "@/components/auth/auth-preview";
import { AccountManagement } from "@/features/trips/account-management";
export default function Page() {
  const mock=process.env.NODE_ENV === "development" && process.env.AUTH_MODE === "local-mock";
  return <div className="stack"><h1>Akun</h1>{mock?<AccountManagement/>:<AuthPreview enabled={false}/>}</div>;
}
