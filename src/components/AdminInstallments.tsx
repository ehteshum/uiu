import React, { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import supabase, { friendlySupabaseError, isSupabaseConfigured } from '../lib/supabase'

const toDateInputValue = (value?: string | null) => {
  if (!value) return ''
  const date = new Date(value)
  if (!isNaN(date.getTime())) {
    return date.toISOString().slice(0, 10)
  }
  return value.slice(0, 10)
}

export default function AdminInstallments() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isAuthed, setIsAuthed] = useState(false)
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [third, setThird] = useState('')
  const [loading, setLoading] = useState(true)
  const [authLoading, setAuthLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    async function load() {
      setLoading(true)
      try {
        const { data, error } = await supabase
          .from('settings')
          .select('value')
          .eq('key', 'installment_dates')
          .single()
        if (!mounted) return
        if (error) {
          // Don't block login UI on this, but surface config/network issues in console.
          console.error('[admin] Failed to load installment dates:', friendlySupabaseError(error))
          return
        }
        if (data?.value) {
          try {
            const parsed = JSON.parse(data.value)
            setFirst(toDateInputValue(parsed.first))
            setSecond(toDateInputValue(parsed.second))
            setThird(toDateInputValue(parsed.third))
          } catch {
            // ignore
          }
        }
      } catch (err) {
        console.error('[admin] Failed to load installment dates:', friendlySupabaseError(err))
      } finally {
        if (mounted) setLoading(false)
      }
    }
    load()
    return () => { mounted = false }
  }, [])

  if (typeof window !== 'undefined' && window.location.pathname !== '/admin' && window.location.hash !== '#/admin') {
    return null
  }

  async function login() {
    setAuthLoading(true)
    setMsg(null)
    if (!isSupabaseConfigured) {
      setMsg('Database is not configured (missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).')
      setAuthLoading(false)
      return
    }
    try {
      const { data, error } = await supabase.rpc('verify_admin_login', {
        p_email: email,
        p_password: password,
      })

      if (error) {
        setMsg(friendlySupabaseError(error))
        return
      }

      if (!data) {
        setMsg('Invalid email or password')
        return
      }

      setIsAuthed(true)
      setPassword('')
      setMsg('Logged in')
    } catch (err) {
      setMsg(friendlySupabaseError(err))
    } finally {
      setAuthLoading(false)
    }
  }

  async function save() {
    setSaving(true)
    setMsg(null)
    try {
      const payload = { first: first || null, second: second || null, third: third || null }
      const { error } = await supabase.from('settings').upsert({ key: 'installment_dates', value: JSON.stringify(payload), updated_at: new Date().toISOString() })
      if (error) setMsg(friendlySupabaseError(error))
      else setMsg('Saved')
    } catch (err) {
      setMsg(friendlySupabaseError(err))
    } finally {
      setSaving(false)
    }
  }

  const status = (
    <p role="status" className="min-h-5 text-sm text-muted">
      {msg}
    </p>
  )

  return (
    <main className="safe-px mx-auto min-h-screen max-w-md py-10 sm:py-16">
      <a href="/" className="btn-link inline-flex items-center gap-1.5">
        <ArrowLeft size={14} />
        Back to calculator
      </a>
      <h1 className="mt-4 text-xl font-semibold tracking-tight">Installment dates</h1>
      <p className="mt-1 text-sm text-muted">
        {isAuthed
          ? 'Set the due date for each installment. The public site shows them automatically.'
          : 'Sign in as an admin to update the dates shown on the public site.'}
      </p>

      {!isAuthed ? (
        <form
          className="card mt-6 space-y-4 p-4 sm:p-5"
          onSubmit={(e) => {
            e.preventDefault()
            void login()
          }}
        >
          <div>
            <label htmlFor="admin-email" className="label mb-1.5 block">Admin email</label>
            <input
              id="admin-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field"
              placeholder="admin@example.com"
            />
          </div>
          <div>
            <label htmlFor="admin-password" className="label mb-1.5 block">Password</label>
            <input
              id="admin-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="field"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={authLoading || !email || !password}
            className="btn btn-primary w-full"
          >
            {authLoading ? 'Checking…' : 'Log in'}
          </button>
          {msg && status}
        </form>
      ) : (
        <div className="card mt-6 space-y-4 p-4 sm:p-5">
          {([
            ['first', '1st installment', first, setFirst],
            ['second', '2nd installment', second, setSecond],
            ['third', '3rd installment', third, setThird],
          ] as const).map(([key, label, value, setValue]) => (
            <div key={key}>
              <label htmlFor={`installment-${key}`} className="label mb-1.5 block">{label}</label>
              <input
                id={`installment-${key}`}
                type="date"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="field"
              />
            </div>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setIsAuthed(false)}
              className="btn btn-secondary"
            >
              Log out
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || loading}
              className="btn btn-primary flex-1"
            >
              {saving ? 'Saving…' : loading ? 'Loading…' : 'Save dates'}
            </button>
          </div>
          {msg && status}
        </div>
      )}
    </main>
  )
}
