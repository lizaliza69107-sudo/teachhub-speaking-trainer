import { DebugPanel } from './components/DebugPanel';
import { AppProvider, useApp } from './state/AppContext';
import { WelcomeScreen } from './screens/WelcomeScreen';
import { FreeTalkScreen } from './screens/FreeTalkScreen';
import { IeltsSetupScreen } from './screens/IeltsSetupScreen';
import { IeltsSessionScreen } from './screens/IeltsSessionScreen';
import { ResultsScreen } from './screens/ResultsScreen';
import { AccountScreen } from './screens/AccountScreen';
import { BillingScreen } from './screens/BillingScreen';
import { AdminScreen } from './screens/AdminScreen';

function Router() {
  const { screen } = useApp();

  switch (screen) {
    case 'welcome':
      return <WelcomeScreen />;
    case 'free-talk':
      return <FreeTalkScreen />;
    case 'ielts-setup':
      return <IeltsSetupScreen />;
    case 'ielts-session':
      return <IeltsSessionScreen />;
    case 'results':
      return <ResultsScreen />;
    case 'account':
      return <AccountScreen />;
    case 'billing':
      return <BillingScreen />;
    case 'admin':
      return <AdminScreen />;
    default:
      return <WelcomeScreen />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <Router />
      <DebugPanel />
    </AppProvider>
  );
}
