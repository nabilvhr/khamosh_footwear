import { useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createClient } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useLocations, errMsg } from '../lib/queries'
import { ROLE_LABEL, type Profile, type UserRole } from '../lib/types'
import { Button, Card, Field, Input, Notice, PageTitle, Select, Spinner } from '../components/ui'

interface UserRow extends Profile {
  email: string
}

const ROLES = Object.keys(ROLE_LABEL) as UserRole[]

/** Owner only: add staff logins and set each person's role and location. */
export function UsersPage() {
  const qc = useQueryClient()
  const { data: locations } = useLocations()
  const { data, isLoading } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const { data, error } = await supabase.from('v_users').select('*').order('full_name')
      if (error) throw error
      return data as UserRow[]
    },
  })
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ full_name: '', email: '', password: '', role: 'biller' as UserRole, location_id: '' })
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const addUser = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      // A throwaway client so signing the new person up does not replace the owner's session.
      const tmp = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const { data: su, error } = await tmp.auth.signUp({
        email: form.email,
        password: form.password,
        options: { data: { full_name: form.full_name } },
      })
      if (error) throw error
      const id = su.user?.id
      if (!id) throw new Error('Sign-up did not return a user')
      // The trigger created an inactive biller profile; set the real role and location.
      const { error: e2 } = await supabase
        .from('profiles')
        .update({ full_name: form.full_name, role: form.role, location_id: form.location_id || null, active: true })
        .eq('id', id)
      if (e2) throw e2
      setMsg({ tone: 'ok', text: `${form.full_name} added. If email confirmation is on in Supabase, they must click the link in their inbox before the first sign-in.` })
      setForm({ full_name: '', email: '', password: '', role: 'biller', location_id: '' })
      setAdding(false)
      qc.invalidateQueries({ queryKey: ['users'] })
    } catch (err) {
      setMsg({ tone: 'error', text: errMsg(err) })
    } finally {
      setBusy(false)
    }
  }

  const update = async (id: string, patch: Partial<Profile>) => {
    const { error } = await supabase.from('profiles').update(patch).eq('id', id)
    if (error) setMsg({ tone: 'error', text: error.message })
    qc.invalidateQueries({ queryKey: ['users'] })
  }

  return (
    <div>
      <PageTitle actions={<Button onClick={() => setAdding(!adding)}>+ Add user</Button>}>Users</PageTitle>

      {adding && (
        <Card className="mb-4">
          <form onSubmit={addUser} className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Field label="Full name">
              <Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required autoFocus />
            </Field>
            <Field label="Email (their login)">
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </Field>
            <Field label="Temporary password" hint="At least 8 characters; they can change it later">
              <Input type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={8} />
            </Field>
            <Field label="Role">
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Location" hint="Required for billing, warehouse and department managers">
              <Select value={form.location_id} onChange={(e) => setForm({ ...form, location_id: e.target.value })}>
                <option value="">None (all locations)</option>
                {locations?.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-end gap-3">
              <Button type="submit" disabled={busy}>
                Create login
              </Button>
              <Button type="button" variant="secondary" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {msg && (
        <div className="mb-4">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}

      {isLoading ? (
        <Spinner />
      ) : (
        <Card>
          <table className="w-full text-left">
            <thead className="text-sm text-stone-500">
              <tr>
                <th className="py-2">Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Location</th>
                <th>Active</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((p) => (
                <tr key={p.id} className="border-t border-stone-100">
                  <td className="py-2 font-medium">{p.full_name}</td>
                  <td className="text-sm">{p.email}</td>
                  <td>
                    <Select value={p.role} onChange={(e) => update(p.id, { role: e.target.value as UserRole })} className="min-h-11">
                      {ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td>
                    <Select value={p.location_id ?? ''} onChange={(e) => update(p.id, { location_id: e.target.value || null })} className="min-h-11">
                      <option value="">All</option>
                      {locations?.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td>
                    <input type="checkbox" className="h-6 w-6" checked={p.active} onChange={(e) => update(p.id, { active: e.target.checked })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
