import { appName, tagline } from "@/lib/app-info";

export default function Home() {
  return (
    <main className="home">
      <h1>{appName}</h1>
      <p>{tagline}</p>
    </main>
  );
}
