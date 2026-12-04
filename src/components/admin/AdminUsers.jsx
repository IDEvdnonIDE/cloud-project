import { useState } from 'react';
import { Alert, Badge, Button, ButtonGroup, Card, Form, Spinner, Table } from 'react-bootstrap';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApi } from '../../hooks/useApi';
import * as api from '../../services/api';
import { ROLES, ROLE_LABELS } from '../../utils/constants';
import { formatDate } from '../../utils/format';
import ConfirmModal from '../ConfirmModal';
import UserFormModal from './UserFormModal';

const ROLE_BADGE = { admin: 'dark', creator: 'primary', user: 'secondary' };

export default function AdminUsers() {
  const { user, refresh } = useAuth();
  const notify = useToast();
  const { data, loading, error, reload } = useApi(() => api.adminGetUsers(user), [user.id]);
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  // null = closed, 'new' = add form, a user object = edit form
  const [editing, setEditing] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const q = query.trim().toLowerCase();
  const users = (data || []).filter(
    (u) => (!role || u.role === role) && (!q || `${u.name} ${u.email}`.toLowerCase().includes(q)),
  );

  const onSaved = (saved, isNew) => {
    setEditing(null);
    notify(isNew ? `Added ${saved.name}` : `Saved ${saved.name}`);
    if (saved.id === user.id) refresh();
    reload();
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await api.adminDeleteUser(toDelete.id, user);
      notify(`Deleted ${toDelete.name}`, 'secondary');
      setToDelete(null);
      reload();
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card>
      <Card.Header className="py-3 d-flex flex-wrap gap-2 justify-content-between align-items-center">
        <h2 className="h5 mb-0">Users{data && ` (${data.length})`}</h2>
        <div className="d-flex gap-2">
          <Form.Control
            type="search"
            size="sm"
            className="rounded-pill px-3"
            placeholder="Search name or email"
            aria-label="Search users"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Form.Select size="sm" className="w-auto" aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Form.Select>
          <Button size="sm" className="text-nowrap" onClick={() => setEditing('new')}>
            + Add user
          </Button>
        </div>
      </Card.Header>

      {loading && !data ? (
        <Card.Body className="text-center">
          <Spinner animation="border" size="sm" />
        </Card.Body>
      ) : error ? (
        <Card.Body>
          <Alert variant="danger" className="mb-0">Couldn’t load users: {error.message}</Alert>
        </Card.Body>
      ) : users.length === 0 ? (
        <Card.Body className="text-center text-body-secondary py-5">No users match these filters.</Card.Body>
      ) : (
        <Table responsive hover className="mb-0 align-middle">
          <thead>
            <tr>
              <th>User</th>
              <th>Role</th>
              <th className="text-center">Recipes</th>
              <th className="text-center">Comments</th>
              <th className="d-none d-md-table-cell">Joined</th>
              <th className="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="fw-semibold d-flex align-items-center gap-2">
                    {u.avatar?.startsWith('http') ? (
                      <img src={u.avatar} alt="" width={24} height={24} className="rounded-circle object-fit-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span aria-hidden="true">{u.avatar}</span>
                    )}
                    {u.name}
                    {u.id === user.id && <span className="text-body-secondary fw-normal"> (you)</span>}
                  </div>
                  <div className="small text-body-secondary">{u.email}</div>
                </td>
                <td>
                  <Badge bg={ROLE_BADGE[u.role]}>{ROLE_LABELS[u.role]}</Badge>
                </td>
                <td className="text-center">{u.recipeCount}</td>
                <td className="text-center">{u.commentCount}</td>
                <td className="d-none d-md-table-cell text-nowrap">{formatDate(u.joinedAt)}</td>
                <td className="text-end">
                  <ButtonGroup size="sm">
                    <Button variant="outline-secondary" onClick={() => setEditing(u)}>
                      Edit
                    </Button>
                    <Button
                      variant="outline-danger"
                      onClick={() => setToDelete(u)}
                      disabled={u.id === user.id}
                      title={u.id === user.id ? 'You can’t delete your own account' : undefined}
                    >
                      Delete
                    </Button>
                  </ButtonGroup>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      {editing && (
        <UserFormModal
          key={editing === 'new' ? 'new' : editing.id}
          editing={editing === 'new' ? null : editing}
          onHide={() => setEditing(null)}
          onSaved={onSaved}
        />
      )}

      <ConfirmModal show={Boolean(toDelete)} title="Delete user?" busy={deleting} onConfirm={confirmDelete} onHide={() => setToDelete(null)}>
        {toDelete?.name} will be removed, along with their {toDelete?.recipeCount} recipe{toDelete?.recipeCount === 1 ? '' : 's'},{' '}
        {toDelete?.commentCount} comment{toDelete?.commentCount === 1 ? '' : 's'} and votes. This can’t be undone.
      </ConfirmModal>
    </Card>
  );
}
