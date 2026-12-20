import { useEffect, useState } from 'react'
import { Check, Gem, Info, Rocket, Sparkles, type LucideIcon } from 'lucide-react'
import type { UsageResponse } from '@beyond/shared'
import { fetchUsage } from '../community/api'
import './plans.css'

type Lang = 'en' | 'ar'

type Plan = { id: 'free' | 'plus' | 'pro'; icon: LucideIcon; name: string; price: number; blurb: string; features: string[] }

export function Plans({ lang }: { lang: Lang }) {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const [usage, setUsage] = useState<UsageResponse | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    void fetchUsage(ac.signal).then(r => { if (r.ok && !ac.signal.aborted) setUsage(r.data) })
    return () => ac.abort()
  }, [])

  const money = new Intl.NumberFormat(lang === 'ar' ? 'ar-AE' : 'en-AE', { style: 'currency', currency: 'AED', maximumFractionDigits: 0 })
  const credits = usage
    ? t(`${usage.allowance} AI credits every day`, `${usage.allowance} رصيدًا للذكاء الاصطناعي يوميًا`)
    : t('Daily AI credits', 'رصيد يومي للذكاء الاصطناعي')
  const plans: Plan[] = [
    {
      id: 'free', icon: Sparkles, name: t('Free', 'مجاني'), price: 0,
      blurb: t('Everything you need to work and play beyond the screen.', 'كل ما تحتاجه للعمل واللعب خارج حدود الشاشة.'),
      features: [
        t('Hand tracking and the spatial workspace', 'تتبّع اليدين ومساحة العمل المكانية'),
        t('All built-in apps and the Arcade', 'كل التطبيقات المدمجة وصالة الألعاب'),
        credits,
        t('Share 5 creations a day', 'شارك 5 إبداعات يوميًا'),
      ],
    },
    {
      id: 'plus', icon: Gem, name: t('Plus', 'بلس'), price: 19,
      blurb: t('For people who create with Beyond AI every day.', 'لمن يبدع مع ذكاء Beyond كل يوم.'),
      features: [
        t('Everything in Free', 'كل ما في المجانية'),
        t('More AI credits each day', 'رصيد يومي أكبر للذكاء الاصطناعي'),
        t('Priority AI when it’s busy', 'أولوية للذكاء الاصطناعي وقت الازدحام'),
        t('More community shares', 'مشاركات أكثر في المجتمع'),
      ],
    },
    {
      id: 'pro', icon: Rocket, name: t('Pro', 'برو'), price: 49,
      blurb: t('For creators, classrooms and power users.', 'للمبدعين والفصول الدراسية والمستخدمين المحترفين.'),
      features: [
        t('Everything in Plus', 'كل ما في بلس'),
        t('The most AI credits', 'أكبر رصيد للذكاء الاصطناعي'),
        t('Highest AI priority', 'أعلى أولوية للذكاء الاصطناعي'),
        t('Early access to new features', 'وصول مبكر إلى الميزات الجديدة'),
      ],
    },
  ]

  return (
    <section className="bp" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="bp-head">
        <h2>{t('Plans', 'الخطط')}</h2>
        <p>{t('Beyond is free to use. Paid plans are planned for people who want more AI.', 'Beyond مجاني. نخطط لخطط مدفوعة لمن يريد المزيد من الذكاء الاصطناعي.')}</p>
      </header>
      <p className="bp-banner" role="note">
        <Info size={18} />
        <span><strong>{t('Not on sale yet.', 'غير متاحة للشراء بعد.')}</strong> {t('Pricing is provisional and may change. Nothing can be bought today.', 'الأسعار مبدئية وقد تتغير. لا يمكن شراء أي خطة حاليًا.')}</span>
      </p>
      <div className="bp-grid">
        {plans.map(p => {
          const Icon = p.icon
          return (
            <article key={p.id} className={`bp-card bp-${p.id}`} aria-labelledby={`bp-${p.id}`}>
              <div className="bp-top">
                <span className="bp-icon"><Icon size={20} /></span>
                <h3 id={`bp-${p.id}`}>{p.name}</h3>
                {p.id === 'free' && <span className="bp-tag">{t('Your plan', 'خطتك')}</span>}
              </div>
              <p className="bp-price">
                <strong>{money.format(p.price)}</strong>
                {p.price > 0 && <span>{t('/ month', '/ شهريًا')}</span>}
              </p>
              <p className="bp-blurb">{p.blurb}</p>
              <ul>
                {p.features.map(f => <li key={f}><Check size={16} />{f}</li>)}
              </ul>
              {p.id === 'free' && usage && (
                <p className="bp-usage">
                  {usage.aiEnabled
                    ? t(`Today: ${usage.remaining} of ${usage.allowance} credits left`, `اليوم: تبقّى ${usage.remaining} من ${usage.allowance}`)
                    : t('Hosted AI is off right now; on-device AI still works where supported.', 'الذكاء الاصطناعي المستضاف متوقف الآن، ويعمل الذكاء على الجهاز حيث يتوفر.')}
                  {usage.aiEnabled && <span className="bp-bar" aria-hidden="true"><i style={{ width: `${(100 * usage.remaining) / (usage.allowance || 1)}%` }} /></span>}
                </p>
              )}
              <button type="button" className="bp-cta" disabled>
                {p.id === 'free' ? t('Current plan', 'الخطة الحالية') : t('Coming soon', 'قريبًا')}
              </button>
            </article>
          )
        })}
      </div>
    </section>
  )
}
