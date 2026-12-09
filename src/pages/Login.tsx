import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { Button, Card, Field, Input, Notice } from '../components/ui'

export function Login() {
  const { signIn } = useAuth()
  const [hasOwner, setHasOwner] = useState<boolean | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    supabase.rpc('has_owner').then(({ data }) => setHasOwner(data !== false))
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    if (hasOwner === false) {
      // First account on this system becomes the owner (handled by a database trigger).
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } })
      if (error) setError(error.message)
      else if (!data.session) setInfo('Account created. Check your email for the confirmation link, then sign in.')
    } else {
      setError(await signIn(email, password))
    }
    setBusy(false)
  }

  const firstRun = hasOwner === false

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
      <Card className="w-full max-w-md">
        <h1 className="mb-1 text-lg font-semibold">Khamosh Footwear</h1>
        <p className="mb-5 text-sm text-slate-500">{firstRun ? 'No accounts yet. Create the owner account.' : 'Sign in to continue'}</p>
        <form onSubmit={submit} className="space-y-4">
          {firstRun && (
            <Field label="Your name">
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} required autoFocus />
            </Field>
          )}
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!firstRun} required />
          </Field>
          <Field label="Password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          {info && <Notice tone="ok">{info}</Notice>}
          <Button type="submit" className="w-full" disabled={busy || hasOwner === null}>
            {busy ? 'Please wait…' : firstRun ? 'Create owner account' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>
  )
}
