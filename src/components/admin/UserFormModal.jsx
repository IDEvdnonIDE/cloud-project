import { useState } from 'react';
import { Alert, Button, Col, Form, Modal, Row } from 'react-bootstrap';
import { useAuth } from '../../context/AuthContext';
import * as api from '../../services/api';
import { ROLES, ROLE_LABELS } from '../../utils/constants';

/** Add a user (no `editing` user) or edit one. */
export default function UserFormModal({ editing, onHide, onSaved }) {
  const { user } = useAuth();
  const isNew = !editing;
  const isSelf = editing?.id === user.id;
  const [form, setForm] = useState({
    name: editing?.name || '',
    email: editing?.email || '',
    role: editing?.role || 'user',
    avatar: editing?.avatar || '',
    bio: editing?.bio || '',
    password: '',
  });
  const [validated, setValidated] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setValidated(true);
    if (!e.currentTarget.checkValidity()) return;
    setBusy(true);
    setError('');
    try {
      const saved = await api.adminSaveUser(editing?.id || null, form, user);
      onSaved(saved, isNew);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal show onHide={onHide} centered>
      <Form noValidate validated={validated} onSubmit={submit}>
        <Modal.Header closeButton>
          <Modal.Title as="h2" className="h5">
            {isNew ? 'Add user' : `Edit ${editing.name}`}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {error && <Alert variant="danger">{error}</Alert>}

          <Form.Group className="mb-3" controlId="admin-user-name">
            <Form.Label>Display name</Form.Label>
            <Form.Control required minLength={2} maxLength={40} value={form.name} onChange={set('name')} />
            <Form.Control.Feedback type="invalid">At least 2 characters.</Form.Control.Feedback>
          </Form.Group>

          <Form.Group className="mb-3" controlId="admin-user-email">
            <Form.Label>Email</Form.Label>
            <Form.Control type="email" required value={form.email} onChange={set('email')} disabled={!isNew} />
            <Form.Control.Feedback type="invalid">Enter a valid email.</Form.Control.Feedback>
            {!isNew && <Form.Text>Email and password are managed by the user’s Firebase login.</Form.Text>}
          </Form.Group>

          <Row className="g-3 mb-3">
            <Form.Group as={Col} sm={8} controlId="admin-user-role">
              <Form.Label>Role</Form.Label>
              <Form.Select value={form.role} onChange={set('role')} disabled={isSelf}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </Form.Select>
              {isSelf && <Form.Text>You can’t change your own role.</Form.Text>}
            </Form.Group>
            <Form.Group as={Col} sm={4} controlId="admin-user-avatar">
              <Form.Label>Avatar</Form.Label>
              <Form.Control maxLength={8} placeholder="🙂" value={form.avatar} onChange={set('avatar')} />
            </Form.Group>
          </Row>

          <Form.Group className="mb-3" controlId="admin-user-bio">
            <Form.Label>Bio</Form.Label>
            <Form.Control as="textarea" rows={2} maxLength={200} value={form.bio} onChange={set('bio')} />
          </Form.Group>

          {isNew && (
            <Form.Group controlId="admin-user-password">
              <Form.Label>Password</Form.Label>
              <Form.Control
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={form.password}
                onChange={set('password')}
              />
              <Form.Control.Feedback type="invalid">At least 6 characters.</Form.Control.Feedback>
            </Form.Group>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={onHide} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving…' : isNew ? 'Add user' : 'Save changes'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}
