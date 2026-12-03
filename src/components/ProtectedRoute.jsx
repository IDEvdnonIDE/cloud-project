import { Button, Container } from 'react-bootstrap';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import EmptyState from './EmptyState';

/** Redirects guests to /login; shows a message if the user's role isn't allowed. */
export default function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  // Wait for Firebase to restore the session before redirecting.
  if (loading) return null;

  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  if (roles && !roles.includes(user.role)) {
    const adminOnly = roles.length === 1 && roles[0] === 'admin';
    return (
      <Container>
        <EmptyState
          icon="🔒"
          title={adminOnly ? 'Admins only' : 'Chefs only'}
          text={
            adminOnly
              ? 'This area is for site administrators.'
              : 'This area is for recipe creators. Create a chef account to start sharing your own recipes.'
          }
          action={
            <Button as={Link} to="/">
              Back to home
            </Button>
          }
        />
      </Container>
    );
  }

  return children;
}
