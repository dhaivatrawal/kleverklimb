import { useState } from "react";
import MarketingLayout from "../../components/MarketingLayout";
import { IMail, IGlobe, ICheck } from "../../components/Icons";

export default function Contact() {
  const [sent, setSent] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", company: "", message: "" });
  function set(k: string, v: string) { setForm((f) => ({ ...f, [k]: v })); }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    // No backend endpoint yet — show a confirmation. (A real mail hook can be added later.)
    setSent(true);
  }
  return (
    <MarketingLayout>
      <section className="mk-page-hero">
        <span className="mk-eyebrow">Contact</span>
        <h1>Get in touch</h1>
        <p className="mk-lead center">Questions about compliance, the product, or partnerships? We'd love to hear from you.</p>
      </section>

      <section className="mk-section mk-contact">
        <div className="mk-contact-info">
          <div className="mk-contact-item">
            <span className="mk-contact-ic"><IMail /></span>
            <div><strong>Email</strong><p>hello@kleverklimb.com</p></div>
          </div>
          <div className="mk-contact-item">
            <span className="mk-contact-ic"><IGlobe /></span>
            <div><strong>Based in</strong><p>United Kingdom</p></div>
          </div>
          <div className="mk-contact-note">
            <p>We typically reply within one working day. For urgent compliance questions, mark your message "Compliance".</p>
          </div>
        </div>

        <form className="mk-card mk-pad mk-contact-form" onSubmit={submit}>
          {sent ? (
            <div className="mk-sent">
              <span className="mk-sent-ic"><ICheck size={28} /></span>
              <h3>Message sent</h3>
              <p className="mk-muted">Thanks, {form.name || "there"}. We'll get back to you at {form.email || "your email"} shortly.</p>
            </div>
          ) : (
            <>
              <div className="mk-field-row">
                <label className="mk-field">
                  <span>Name</span>
                  <input required value={form.name} onChange={(e) => set("name", e.target.value)} />
                </label>
                <label className="mk-field">
                  <span>Email</span>
                  <input type="email" required value={form.email} onChange={(e) => set("email", e.target.value)} />
                </label>
              </div>
              <label className="mk-field">
                <span>Company (optional)</span>
                <input value={form.company} onChange={(e) => set("company", e.target.value)} />
              </label>
              <label className="mk-field">
                <span>Message</span>
                <textarea rows={5} required value={form.message} onChange={(e) => set("message", e.target.value)} />
              </label>
              <button className="mk-btn solid" type="submit">Send message</button>
            </>
          )}
        </form>
      </section>
    </MarketingLayout>
  );
}
