import { Button, Card, Col, Row, Spinner } from 'react-bootstrap';
import { useAuth } from '../../context/AuthContext';
import { useApi } from '../../hooks/useApi';
import * as api from '../../services/api';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function AdminOverview({ onOpen }) {
  const { user } = useAuth();
  const { data, loading, error } = useApi(() => api.getAdminStats(user), [user.id]);

  if (loading && !data) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" size="sm" />
      </div>
    );
  }
  if (error) return <p className="text-danger">{error.message}</p>;

  const cards = [
    { tab: 'recipes', label: 'Recipes', value: data.recipes, hint: plural(data.cuisines, 'cuisine') },
    {
      tab: 'users',
      label: 'Users',
      value: data.users.total,
      hint: `${plural(data.users.creator, 'chef')} · ${plural(data.users.user, 'food lover')} · ${plural(data.users.admin, 'admin')}`,
    },
    { tab: 'comments', label: 'Comments', value: data.comments, hint: 'Across all recipes' },
  ];

  return (
    <Row xs={1} sm={2} lg={3} className="g-3">
      {cards.map((c) => (
        <Col key={c.label}>
          <Card className="h-100">
            <Card.Body className="d-flex flex-column">
              <div className="text-body-secondary small">{c.label}</div>
              <div className="fs-2 fw-bold">{c.value}</div>
              <div className="small text-body-secondary flex-grow-1">{c.hint}</div>
              {c.tab && (
                <Button variant="link" className="p-0 mt-2 align-self-start" onClick={() => onOpen(c.tab)}>
                  Manage {c.label.toLowerCase()}
                </Button>
              )}
            </Card.Body>
          </Card>
        </Col>
      ))}
    </Row>
  );
}
