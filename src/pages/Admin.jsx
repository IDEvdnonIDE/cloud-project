import { Container, Nav, Tab } from 'react-bootstrap';
import { useSearchParams } from 'react-router-dom';
import AdminComments from '../components/admin/AdminComments';
import AdminOverview from '../components/admin/AdminOverview';
import AdminRecipes from '../components/admin/AdminRecipes';
import AdminUsers from '../components/admin/AdminUsers';

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'recipes', label: 'Recipes' },
  { key: 'users', label: 'Users' },
  { key: 'comments', label: 'Comments' },
];

export default function Admin() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab = TABS.some((t) => t.key === requested) ? requested : 'overview';
  const open = (key) => setParams(key === 'overview' ? {} : { tab: key });

  return (
    <Container>
      <div className="mb-4">
        <h1 className="h3 mb-0">Admin panel</h1>
        <span className="text-body-secondary">Add, edit and remove recipes, users and comments across the site.</span>
      </div>

      <Tab.Container activeKey={tab} onSelect={open} mountOnEnter unmountOnExit>
        <Nav variant="tabs" className="mb-4">
          {TABS.map((t) => (
            <Nav.Item key={t.key}>
              <Nav.Link eventKey={t.key}>{t.label}</Nav.Link>
            </Nav.Item>
          ))}
        </Nav>
        <Tab.Content>
          <Tab.Pane eventKey="overview">
            <AdminOverview onOpen={open} />
          </Tab.Pane>
          <Tab.Pane eventKey="recipes">
            <AdminRecipes />
          </Tab.Pane>
          <Tab.Pane eventKey="users">
            <AdminUsers />
          </Tab.Pane>
          <Tab.Pane eventKey="comments">
            <AdminComments />
          </Tab.Pane>
        </Tab.Content>
      </Tab.Container>
    </Container>
  );
}
