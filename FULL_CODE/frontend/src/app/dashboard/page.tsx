import { redirect } from "next/navigation";

// Directly redirects to the core assessment flow
export default function DashboardPage() {
  redirect("/assessment");
}
