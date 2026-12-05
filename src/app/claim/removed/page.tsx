import type { Metadata } from "next";

export const metadata: Metadata = { title: "Profile removed", robots: { index: false } };

export default function Removed() {
  return (
    <section className="bench-section is-cream bench-stack" style={{ maxWidth: 640 }}>
      <div className="text_title">Purvey Bench</div>
      <h1 className="bench-h-section">Your profile has been removed</h1>
      <p className="bench-lede" style={{ margin: 0 }}>It&rsquo;s no longer on Purvey Bench, and we won&rsquo;t email you about it again. If you change your mind, you can list your brokerage free any time.</p>
    </section>
  );
}
