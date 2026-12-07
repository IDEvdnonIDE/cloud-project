import { useState } from 'react';
import { Alert, Button, ButtonGroup, Card, Form, Modal, Spinner, Table } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApi } from '../../hooks/useApi';
import * as api from '../../services/api';
import { formatDate, truncate } from '../../utils/format';
import ConfirmModal from '../ConfirmModal';

const MAX_LENGTH = 1000;

export default function AdminComments() {
  const { user } = useAuth();
  const notify = useToast();
  const { data, loading, error, reload } = useApi(() => api.adminGetComments(user), [user.id]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const q = query.trim().toLowerCase();
  const comments = (data || []).filter(
    (c) => !q || [c.body, c.author.name, c.recipe.title].join(' ').toLowerCase().includes(q),
  );

  const startEdit = (c) => {
    setEditing(c);
    setText(c.body);
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.adminUpdateComment(editing.id, text, user);
      notify('Comment updated');
      setEditing(null);
      reload();
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await api.deleteComment(toDelete.id, user, toDelete.recipeId);
      notify('Comment deleted', 'secondary');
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
        <h2 className="h5 mb-0">Comments{data && ` (${data.length})`}</h2>
        <Form.Control
          type="search"
          size="sm"
          className="rounded-pill px-3 w-auto"
          placeholder="Search text, author or recipe"
          aria-label="Search comments"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Card.Header>

      {loading && !data ? (
        <Card.Body className="text-center">
          <Spinner animation="border" size="sm" />
        </Card.Body>
      ) : error ? (
        <Card.Body>
          <Alert variant="danger" className="mb-0">Couldn’t load comments: {error.message}</Alert>
        </Card.Body>
      ) : comments.length === 0 ? (
        <Card.Body className="text-center text-body-secondary py-5">{q ? `No comments match “${query}”.` : 'No comments yet.'}</Card.Body>
      ) : (
        <Table responsive hover className="mb-0 align-middle">
          <thead>
            <tr>
              <th>Comment</th>
              <th>Author</th>
              <th className="d-none d-md-table-cell">Posted</th>
              <th className="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            {comments.map((c) => (
              <tr key={c.id}>
                <td>
                  <div>{truncate(c.body, 120)}</div>
                  <div className="small text-body-secondary">
                    on{' '}
                    <Link to={`/recipes/${c.recipe.id}`} className="text-reset">
                      {c.recipe.emoji} {c.recipe.title}
                    </Link>
                    {c.editedAt && ' · edited'}
                  </div>
                </td>
                <td className="text-nowrap">
                  <span className="d-inline-flex align-items-center gap-2">
                    {c.author.avatar?.startsWith('http') ? (
                      <img src={c.author.avatar} alt="" width={24} height={24} className="rounded-circle object-fit-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <span aria-hidden="true">{c.author.avatar}</span>
                    )}
                    {c.author.name}
                  </span>
                </td>
                <td className="d-none d-md-table-cell text-nowrap">{formatDate(c.createdAt)}</td>
                <td className="text-end">
                  <ButtonGroup size="sm">
                    <Button variant="outline-secondary" onClick={() => startEdit(c)}>
                      Edit
                    </Button>
                    <Button variant="outline-danger" onClick={() => setToDelete(c)}>
                      Delete
                    </Button>
                  </ButtonGroup>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <Modal show={Boolean(editing)} onHide={() => setEditing(null)} centered>
        <Form onSubmit={saveEdit}>
          <Modal.Header closeButton>
            <Modal.Title as="h2" className="h5">
              Edit comment by {editing?.author.name}
            </Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <Form.Group controlId="admin-comment-body">
              <Form.Label visuallyHidden>Comment</Form.Label>
              <Form.Control as="textarea" rows={4} maxLength={MAX_LENGTH} value={text} onChange={(e) => setText(e.target.value)} />
              <Form.Text>
                {text.length}/{MAX_LENGTH}
              </Form.Text>
            </Form.Group>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !text.trim()}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      <ConfirmModal show={Boolean(toDelete)} title="Delete comment?" busy={deleting} onConfirm={confirmDelete} onHide={() => setToDelete(null)}>
        This comment by {toDelete?.author.name} will be removed permanently.
      </ConfirmModal>
    </Card>
  );
}
