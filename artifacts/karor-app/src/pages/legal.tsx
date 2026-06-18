/**
 * Legal / Content Disclaimer page
 * Route: /legal
 *
 * Satisfies Google Play Store content-policy requirements for aggregator apps.
 */
import { Shell } from "@/components/layout/Shell";
import { Shield, FileText, Mail, AlertTriangle, CheckCircle2, Flag, BadgeDollarSign } from "lucide-react";
import { Link } from "wouter";

export default function Legal() {
  return (
    <Shell>
      <div className="max-w-3xl mx-auto px-4 py-10 space-y-10">

        {/* ── Header ────────────────────────────────────────────────────────── */}
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-primary/15 flex items-center justify-center flex-shrink-0">
            <Shield className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Legal & Content Disclaimer</h1>
            <p className="text-white/40 text-sm mt-0.5">Last updated: June 2026</p>
          </div>
        </div>

        {/* ── Zero-Fee Commitment ───────────────────────────────────────────── */}
        <div className="rounded-2xl border border-green-500/30 bg-green-500/[0.06] p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-green-500/15 flex items-center justify-center flex-shrink-0">
              <BadgeDollarSign className="w-5 h-5 text-green-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Zero-Fee Commitment</h2>
              <p className="text-green-400/70 text-xs mt-0.5">Effective June 2026 · Permanent policy</p>
            </div>
          </div>
          <p className="text-white/60 text-sm leading-relaxed">
            <strong className="text-white">Karor Ki App is, and will remain, 100% free for every user.</strong>{" "}
            There are no subscription fees, paywalls, premium tiers, or hidden charges of any kind.
            All dramas, movies, reels, live streams, and platform features are accessible at zero cost.
          </p>
          <ul className="space-y-2 text-sm text-white/60">
            <li className="flex items-start gap-2"><span className="text-green-400 mt-0.5">✓</span> No account required to browse or watch content</li>
            <li className="flex items-start gap-2"><span className="text-green-400 mt-0.5">✓</span> No subscription, membership, or in-app purchase of any kind</li>
            <li className="flex items-start gap-2"><span className="text-green-400 mt-0.5">✓</span> All content is aggregated from free, publicly accessible sources (YouTube)</li>
            <li className="flex items-start gap-2"><span className="text-green-400 mt-0.5">✓</span> Backend infrastructure uses only free-tier and open-source services</li>
            <li className="flex items-start gap-2"><span className="text-green-400 mt-0.5">✓</span> No user payment data is collected, stored, or processed</li>
            <li className="flex items-start gap-2"><span className="text-green-400 mt-0.5">✓</span> Content discovery bots use only free public APIs (YouTube Data API v3, TMDB free tier)</li>
          </ul>
          <p className="text-white/40 text-xs leading-relaxed border-t border-white/8 pt-3">
            Our platform's infrastructure relies exclusively on free-tier cloud services.
            No premium API subscriptions or paid third-party services are active in production.
            Geolocation is provided by ip-api.com (free, no API key). Video embeds are served
            directly by YouTube's free iFrame API. Database and hosting run on Replit's platform.
          </p>
        </div>

        {/* ── Content Policy ────────────────────────────────────────────────── */}
        <Section icon={<FileText className="w-5 h-5 text-primary" />} title="Content Aggregation Policy">
          <p>
            Karor Ki App is a <strong>video discovery and aggregation platform</strong>. All video
            content displayed within this application is sourced from third-party providers
            (including but not limited to YouTube Data API v3) and is presented solely for
            informational and entertainment purposes.
          </p>
          <p>
            We do not host, store, upload, or permanently cache any video files on our servers.
            All playback occurs via embedded iFrame players provided directly by the originating
            platform (e.g. YouTube). We have no control over the original content after it
            leaves the source platform.
          </p>
          <ul>
            <li>✅ All content is filtered for safe-search compliance before display</li>
            <li>✅ Adult, violent, and NSFW content is blocked at the API level</li>
            <li>✅ Content is automatically removed after 7 days of inactivity</li>
            <li>✅ Only entertainment drama, romance, and action genres are permitted</li>
          </ul>
        </Section>

        {/* ── DMCA & Copyright ──────────────────────────────────────────────── */}
        <Section icon={<AlertTriangle className="w-5 h-5 text-yellow-400" />} title="DMCA & Copyright Takedown">
          <p>
            Karor Ki App respects intellectual property rights and complies with the
            Digital Millennium Copyright Act (DMCA), 17 U.S.C. § 512, and equivalent
            international copyright legislation.
          </p>
          <p>
            If you believe any content displayed on this platform infringes your copyright,
            you may submit a takedown notice using either of the following methods:
          </p>
          <div className="bg-white/[0.03] border border-white/8 rounded-xl p-4 space-y-2 text-sm">
            <p className="font-semibold text-white">In-app reporting (preferred)</p>
            <p className="text-white/50">
              Tap the <Flag className="inline w-3.5 h-3.5 mx-0.5 text-red-400" /> flag icon on any
              video card and select "Copyright / DMCA".
            </p>
          </div>
          <div className="bg-white/[0.03] border border-white/8 rounded-xl p-4 space-y-2 text-sm">
            <p className="font-semibold text-white">Email</p>
            <a
              href="mailto:dmca@karor.app"
              className="text-primary underline hover:text-primary/80 transition-colors"
            >
              dmca@karor.app
            </a>
            <p className="text-white/40 text-xs">
              Include: your contact information, identification of the copyrighted work,
              identification of the allegedly infringing material, and a good-faith statement.
            </p>
          </div>
          <p className="text-white/40 text-xs">
            Upon receipt of a valid DMCA notice, we will remove or disable access to the
            allegedly infringing content within <strong className="text-white/60">48 hours</strong>{" "}
            and notify the content source platform.
          </p>
        </Section>

        {/* ── Safe-Search Compliance ────────────────────────────────────────── */}
        <Section icon={<CheckCircle2 className="w-5 h-5 text-green-400" />} title="Safe-Search & Child Safety">
          <p>
            All content discovery queries include <code className="text-primary">safeSearch=strict</code>{" "}
            where supported by the upstream API. Our platform enforces a multi-layer content
            filter:
          </p>
          <ol>
            <li><strong>API-level:</strong> safeSearch=strict on every request</li>
            <li><strong>Category filter:</strong> NSFW categories hard-blocked</li>
            <li><strong>Keyword blocklist:</strong> 80+ prohibited terms screened on title &amp; description</li>
            <li><strong>Whitelist gate:</strong> Only entertainment genres permitted (drama, romance, action)</li>
            <li><strong>Auto-pruner:</strong> Inactive or broken content purged every 7 days</li>
          </ol>
          <p>
            This application is not directed at children under 13 and does not knowingly
            collect personal information from minors.
          </p>
        </Section>

        {/* ── Privacy ───────────────────────────────────────────────────────── */}
        <Section icon={<Shield className="w-5 h-5 text-blue-400" />} title="Privacy & Data">
          <p>
            Karor Ki App uses IP-based geolocation solely to personalise content recommendations
            by region. No geolocation data is stored beyond the current session. We do not
            sell, rent, or share user data with third parties for advertising purposes.
          </p>
          <p>
            For full details, contact us at{" "}
            <a href="mailto:privacy@karor.app" className="text-primary underline">
              privacy@karor.app
            </a>.
          </p>
        </Section>

        {/* ── Disclaimer ────────────────────────────────────────────────────── */}
        <Section icon={<FileText className="w-5 h-5 text-white/40" />} title="Disclaimer of Warranties">
          <p className="text-white/50 text-sm leading-relaxed">
            THIS APPLICATION IS PROVIDED "AS IS" WITHOUT WARRANTY OF ANY KIND. WE MAKE NO
            REPRESENTATIONS OR WARRANTIES REGARDING THE ACCURACY, COMPLETENESS, OR
            SUITABILITY OF ANY CONTENT DISPLAYED. USE IS AT YOUR OWN RISK. WE ARE NOT
            RESPONSIBLE FOR CONTENT HOSTED ON THIRD-PARTY PLATFORMS.
          </p>
        </Section>

        {/* ── Contact ───────────────────────────────────────────────────────── */}
        <div className="flex items-center gap-3 p-4 bg-white/[0.03] border border-white/8 rounded-2xl">
          <Mail className="w-5 h-5 text-primary flex-shrink-0" />
          <div>
            <p className="text-sm font-semibold text-white">Legal contact</p>
            <a href="mailto:legal@karor.app" className="text-xs text-primary underline">
              legal@karor.app
            </a>
          </div>
        </div>

        <p className="text-center text-white/20 text-xs pb-4">
          © {new Date().getFullYear()} Karor Ki App · All rights reserved ·{" "}
          <Link href="/" className="underline hover:text-white/40 transition-colors">
            Back to Home
          </Link>
        </p>
      </div>
    </Shell>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2.5">
        {icon}
        <h2 className="text-lg font-bold text-white">{title}</h2>
      </div>
      <div className="space-y-3 text-white/60 text-sm leading-relaxed pl-1 [&_strong]:text-white/80 [&_code]:bg-white/8 [&_code]:px-1 [&_code]:rounded [&_ul]:space-y-1 [&_ul]:list-none [&_ol]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5">
        {children}
      </div>
    </section>
  );
}
