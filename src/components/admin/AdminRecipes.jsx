import { useState } from 'react';
import { Button, ButtonGroup, Card, Form, Spinner, Table } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useApi } from '../../hooks/useApi';
import * as api from '../../services/api';
import { formatDate } from '../../utils/format';
import ConfirmModal from '../ConfirmModal';

export default function AdminRecipes() {
  const { user } = useAuth();
  const notify = useToast();
  const { data, loading, reload } = useApi(() => api.getRecipes({ sort: 'new' }), []);
  const [query, setQuery] = useState('');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const q = query.trim().toLowerCase();
  const recipes = (data || []).filter((r) => !q || [r.title, r.cuisine, r.author.name].join(' ').toLowerCase().includes(q));

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await api.deleteRecipe(toDelete.id, user);
      notify(`Deleted “${toDelete.title}”`, 'secondary');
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
        <h2 className="h5 mb-0">Recipes{data && ` (${data.length})`}</h2>
        <div className="d-flex gap-2">
          <Form.Control
            type="search"
            size="sm"
            className="rounded-pill px-3"
            placeholder="Search title, cuisine or chef"
            aria-label="Search recipes"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button as={Link} to="/admin/recipes/new" size="sm" className="text-nowrap">
            + New recipe
          </Button>
        </div>
      </Card.Header>

      {loading && !data ? (
        <Card.Body className="text-center">
          <Spinner animation="border" size="sm" />
        </Card.Body>
      ) : recipes.length === 0 ? (
        <Card.Body className="text-center text-body-secondary py-5">{q ? `No recipes match “${query}”.` : 'No recipes yet.'}</Card.Body>
      ) : (
        <Table responsive hover className="mb-0 align-middle">
          <thead>
            <tr>
              <th>Recipe</th>
              <th>Chef</th>
              <th className="d-none d-md-table-cell">Published</th>
              <th className="text-center">Comments</th>
              <th className="text-end">Actions</th>
            </tr>
          </thead>
          <tbody>
            {recipes.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link to={`/recipes/${r.id}`} className="fw-semibold text-reset">
                    {r.emoji} {r.title}
                  </Link>
                  <div className="small text-body-secondary">
                    {r.cuisine} · {r.difficulty}
                  </div>
                </td>
                <td className="text-nowrap">
                  <Link to={`/chefs/${r.author.id}`} className="text-reset">
                    {r.author.name}
                  </Link>
                </td>
                <td className="d-none d-md-table-cell text-nowrap">{formatDate(r.createdAt)}</td>
                <td className="text-center">{r.commentCount}</td>
                <td className="text-end">
                  <ButtonGroup size="sm">
                    <Button as={Link} to={`/admin/recipes/${r.id}/edit`} variant="outline-secondary">
                      Edit
                    </Button>
                    <Button variant="outline-danger" onClick={() => setToDelete(r)}>
                      Delete
                    </Button>
                  </ButtonGroup>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <ConfirmModal show={Boolean(toDelete)} title="Delete recipe?" busy={deleting} onConfirm={confirmDelete} onHide={() => setToDelete(null)}>
        “{toDelete?.title}” by {toDelete?.author.name}, and all of its votes and comments, will be removed permanently.
      </ConfirmModal>
    </Card>
  );
}
