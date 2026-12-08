import { useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useSuppliers, errMsg } from '../lib/queries'
import type { Supplier } from '../lib/types'
import { Button, Card, Field, Input, Notice, PageTitle, Spinner } from '../components/ui'

const empty: Omit<Supplier, 'id' | 'active'> = {
  name: '',
  gstin: '',
  state_code: '',
  address: '',
  phone: '',
  email: '',
  payment_terms: '',
}

export function SuppliersPage() {
  const { data, isLoading } = useSuppliers()
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Partial<Supplier> | null>(null)
  const [error, setError] = useState<string | null>(null)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!editing) return
    setError(null)
    const gstin = (editing.gstin || '').toUpperCase().trim() || null
    const row = {
      ...editing,
      gstin,
      state_code: gstin ? gstin.slice(0, 2) : editing.state_code || null,
    }
    const { error } = editing.id
      ? await supabase.from('suppliers').update(row).eq('id', editing.id)
      : await supabase.from('suppliers').insert(row)
    if (error) return setError(error.message)
    setEditing(null)
    qc.invalidateQueries({ queryKey: ['suppliers'] })
  }

  return (
    <div>
      <PageTitle actions={<Button onClick={() => setEditing({ ...empty })}>+ New supplier</Button>}>Suppliers</PageTitle>

      {editing && (
        <Card className="mb-6">
          <form onSubmit={save} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field label="Name">
              <Input value={editing.name || ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required autoFocus />
            </Field>
            <Field label="GSTIN" hint="15 characters; leave blank if unregistered">
              <Input
                value={editing.gstin || ''}
                onChange={(e) => setEditing({ ...editing, gstin: e.target.value.toUpperCase() })}
                maxLength={15}
                pattern="[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]"
                title="Enter a valid 15-character GSTIN"
              />
            </Field>
            <Field label="Phone">
              <Input value={editing.phone || ''} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input type="email" value={editing.email || ''} onChange={(e) => setEditing({ ...editing, email: e.target.value })} />
            </Field>
            <Field label="Address">
              <Input value={editing.address || ''} onChange={(e) => setEditing({ ...editing, address: e.target.value })} />
            </Field>
            <Field label="Payment terms" hint="for example: 30 days">
              <Input value={editing.payment_terms || ''} onChange={(e) => setEditing({ ...editing, payment_terms: e.target.value })} />
            </Field>
            {error && (
              <div className="md:col-span-2">
                <Notice tone="error">{errMsg(error)}</Notice>
              </div>
            )}
            <div className="flex gap-3 md:col-span-2">
              <Button type="submit">Save</Button>
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <Spinner />
      ) : (
        <Card>
          <table className="w-full text-left">
            <thead className="text-sm text-stone-500">
              <tr>
                <th className="py-2">Name</th>
                <th>GSTIN</th>
                <th>Phone</th>
                <th>Terms</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {data?.map((s) => (
                <tr key={s.id} className="border-t border-stone-100">
                  <td className="py-3 font-medium">{s.name}</td>
                  <td className="font-mono text-sm">{s.gstin}</td>
                  <td>{s.phone}</td>
                  <td>{s.payment_terms}</td>
                  <td className="text-right">
                    <Button variant="ghost" onClick={() => setEditing(s)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
              {data?.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-stone-500">
                    No suppliers yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
