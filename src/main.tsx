import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import App from './App.tsx';
import {LoginScreen} from './components/LoginScreen';
import {clearSession, readSession, writeSession} from './auth/session';
import './index.css';

function Root() {
  const [userEmail, setUserEmail] = useState<string | null>(() => readSession());

  if (!userEmail) {
    return (
      <LoginScreen
        onAuthenticated={(email, remember) => {
          writeSession(email, remember);
          setUserEmail(email);
        }}
      />
    );
  }

  return (
    <App
      userEmail={userEmail}
      onLogout={() => {
        clearSession();
        setUserEmail(null);
      }}
    />
  );
}

createRoot(document.getElementById('root')!).render(<Root />);
