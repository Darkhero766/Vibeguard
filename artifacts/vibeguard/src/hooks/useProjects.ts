import { useCallback, useEffect, useRef, useState } from 'react';
import { apiUrl } from '@/lib/api';
import {
  githubChoices,
  githubReturn,
  projectRequest,
  projectList,
  readTab,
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
  const pending = useRef<Promise<string[]> | null>(null);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    async function loadGitHub() {
      const url = new URL(window.location.href);
      const callback = githubReturn(url);
      const clearReturn = () => {
        for (const param of ['installation_id', 'state', 'setup_action']) url.searchParams.delete(param);
        history.replaceState(history.state, '', url);
      };
      if (callback === 'pending') {
        // Leave a pending return visible until the next intentional refresh.
        if (revision === 0)
          throw Error('GitHub approval is pending. Ask your organization owner to approve access.');
        clearReturn();
      }
      if (callback && callback !== 'pending') {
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
      return projectRequest(apiUrl('/api/github/app/repos?refresh=true'), token, undefined, signal)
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
          setGithubError(error.message || 'Cannot confirm GitHub access.');
        }
      });
    const protectedRepos = projectRequest(apiUrl('/api/protection'), token, undefined, signal)
      .then(projectList)
      .then((rows) => {
        if (!signal.aborted) {
          setProjects(rows);
          setProjectError('');
        }
      })
      .catch(() => {
        if (!signal.aborted)
          setProjectError('Could not refresh your projects. Protection status is unknown.');
      });
    void Promise.all([github, protectedRepos]).then(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, revision]);
  return {
    project,
    projects,
    choices,
    select,
    save,
    loading,
    githubError,
    projectError,
    returned,
    setReturned,
    refresh,
  };
}
