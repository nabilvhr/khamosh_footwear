import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { useLocations } from '../lib/queries'
import { ROLE_LABEL, type Profile } from '../lib/types'
import { Card, Notice, PageTitle, Spinner } from '../components/ui'

/**
 * Phase 1: users are created in the Supabase dashboard (Authentication > Users),
 * then a profile row is added here by the owner. Self-service invites come later.
 */
export function UsersPage() {
  const { data: locations } = useLocations()
  const { data, isLoading } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').order('full_name')
      if (error) throw error
      return data as Profile[]
    },
  })

  return (
    <div>
      <PageTitle>Users</PageTitle>
      <Notice tone="warn">
        To add a user: create the login in the Supabase dashboard (Authentication → Users), then insert a row in <code>profiles</code> with
        the user id, name, role and location. An in-app invite screen is planned.
      </Notice>
      {isLoading ? (
        <Spinner />
      ) : (
        <Card className="mt-4">
          <table className="w-full text-left">
            <thead className="text-sm text-stone-500">
              <tr>
                <th className="py-2">Name</th>
                <th>Role</th>
                <th>Location</th>
                <th>Active</th>
              </tr>
            </thead>
            <tbody>
              {data?.map((p) => (
                <tr key={p.id} className="border-t border-stone-100">
                  <td className="py-3 font-medium">{p.full_name}</td>
                  <td>{ROLE_LABEL[p.role]}</td>
                  <td>{locations?.find((l) => l.id === p.location_id)?.name ?? '—'}</td>
                  <td>{p.active ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
