import { useCallback, useEffect, useRef, useState } from 'react';
import { apiUrl } from '@/lib/api';
import {
  githubChoices,
  githubReturn,
  InvalidGitHubReturn,
  projectRequest,
  readDashboard,
  projectList,
  readTab,
  dashboardPreview,
  rememberCheck,
  writeTab,
  storageKey,
  type Project,
} from '@/lib/projectSetup';

export function useProjects(uid: string, token: string) {
  const key = storageKey(uid, '', 'selected');
  const [selected, setSelected] = useState(() => readTab<string>(key));
  const [projects, setProjects] = useState<Project[]>([]);
  const [choices, setChoices] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [readingProjects, setReadingProjects] = useState(true);
  const [saved, setSaved] = useState(() => dashboardPreview(uid));
  const [slow, setSlow] = useState(false);
  const [reconnect, setReconnect] = useState(false);
  const [githubError, setGithubError] = useState('');
  const [projectError, setProjectError] = useState('');
  const [returned, setReturned] = useState(false);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((n) => n + 1);
  const project = projects.find((p) => p.repo === selected) ?? projects[0];
  const select = (repo: string) => {
    writeTab(key, repo);
    setSelected(repo);
  };
  const save = useCallback((p: Project) => {
    setProjects((prev) => [p, ...prev.filter((other) => other.repo !== p.repo)]);
  }, []);
  useEffect(() => {
    if (project && !readingProjects && !projectError) rememberCheck(uid, project);
  }, [uid, project, readingProjects, projectError]);

  const pending = useRef<Promise<string[]> | null>(null);
  useEffect(() => {
    if (!token) {
      setSaved(null);
      setProjects([]);
      setLoading(false);
      setReadingProjects(false);
      setProjectError('Your session needs refreshing. Sign in again.');
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setReadingProjects(true);
    setSaved(dashboardPreview(uid));
    setSlow(false);
    setReconnect(false);
    setGithubError('');
    setProjectError('');
    const slowTimer = window.setTimeout(() => setSlow(true), 3500);
    let completing = false;
    let approvalPending = false;
    async function loadGitHub() {
      const url = new URL(window.location.href);
      const callback = githubReturn(url);
      const clearReturn = () => {
        for (const param of ['installation_id', 'state', 'setup_action']) url.searchParams.delete(param);
        history.replaceState(history.state, '', url);
      };
      if (callback === 'pending') {
        // Leave a pending return visible until the next intentional refresh.
        if (revision === 0) {
          approvalPending = true;
          throw Error('GitHub approval is pending. Ask your organization owner to approve access.');
        }
        clearReturn();
      }
      if (callback && callback !== 'pending') {
        completing = true;
        // Share the signed, one-time exchange across React effect replays.
        pending.current ??= projectRequest(apiUrl('/api/github/app/complete'), token, callback).then(
          (data) => githubChoices(data.repositories),
        );
        const repos = await pending.current;
        if (!signal.aborted) {
          clearReturn();
          setReturned(true);
        }
        return repos;
      }
      // Do not mint a GitHub token and enumerate the installation on every visit.
      // Manual refresh and approval returns still bypass the server's two-minute cache.
      const query = revision || callback ? '?refresh=true' : '';
      return readDashboard(apiUrl('/api/github/app/repos' + query), token, signal)
        .then(githubChoices)
        .catch((error) => {
          if (error.status === 404) return [];
          throw error;
        });
    }
    const github = loadGitHub()
      .then((repos) => {
        if (!signal.aborted) {
          setChoices(repos);
          setGithubError('');
        }
      })
      .catch((error) => {
        if (!signal.aborted) {
          pending.current = null;
          setChoices([]);
          const expired = error instanceof InvalidGitHubReturn || (completing && error.status === 403);
          setReconnect(expired);
          setGithubError(
            approvalPending
              ? error.message
              : expired
                ? 'The GitHub setup link has expired or is incomplete.'
                : error.status === 401
                  ? 'Your session needs refreshing. Sign in again.'
                  : completing
                    ? 'Could not confirm GitHub setup. Check your connection before retrying.'
                    : 'GitHub access is unconfirmed. Try refreshing in a moment.',
          );
        }
      });
    const protectedRepos = readDashboard(apiUrl('/api/protection'), token, signal)
      .then(projectList)
      .then((rows) => {
        if (!signal.aborted) {
          setProjects(rows);
          if (!rows.length) rememberCheck(uid);
          setProjectError('');
        }
      })
      .catch((error) => {
        if (signal.aborted) return;
        if (error.status === 401 || error.status === 403) {
          rememberCheck(uid);
          setProjects([]);
        }
        setProjectError(
          error.status === 401
            ? 'Your session needs refreshing. Sign in again.'
            : 'Could not refresh your projects. Protection status is unknown.',
        );
      })
      .finally(() => {
        if (!signal.aborted) setReadingProjects(false);
      });
    void Promise.all([github, protectedRepos]).then(() => {
      window.clearTimeout(slowTimer);
      if (!signal.aborted) {
        setSlow(false);
        setLoading(false);
      }
    });
    return () => {
      window.clearTimeout(slowTimer);
      controller.abort();
    };
  }, [uid, token, revision]);
  return {
    project,
    readingProjects,
    saved: readingProjects && !project ? saved : null,
    projects,
    choices,
    select,
    save,
    loading,
    slow,
    reconnect,
    githubError,
    projectError,
    returned,
    setReturned,
    refresh,
  };
}
