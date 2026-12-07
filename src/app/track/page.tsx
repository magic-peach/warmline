import { redirect } from "next/navigation";

// Old address, kept so bookmarks and the README keep working.
export default function Page() {
  redirect("/outreach");
}
