import { appName, tagline } from "@/lib/app-info";

export default function Home() {
  return (
    <main className="home">
      <p className="label">Runs on localhost</p>
      <div className="home-title">
        <h1 className="display">
          <span className="rise-line">
            <span>{appName}</span>
          </span>
        </h1>
        <hr className="hairline" />
        <p className="reading">{tagline}</p>
      </div>
    </main>
  );
}
