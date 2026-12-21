import { AuthPreview } from "@/components/auth/auth-preview";
export default function Page() {
  return <div className="stack"><h1>Masuk</h1><AuthPreview enabled={process.env.NODE_ENV === "development" && process.env.AUTH_MODE === "local-mock"}/></div>;
}
