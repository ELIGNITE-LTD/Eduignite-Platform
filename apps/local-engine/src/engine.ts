import path from 'node:path';
import type http from 'node:http';
import { loadSecret } from './auth/jwt';
import { openDatabase, type Db } from './db/connection';
import { createHttpServer, Router } from './http/server';
import { registerAuth } from './api/auth';
import { registerSchools } from './api/schools';
import { registerShell } from './api/shell';
import { registerLists } from './api/lists';
import { registerPeople } from './api/people';
import { registerStudents } from './api/students';
import { registerAttendance } from './api/attendance';
import { registerGrades } from './api/grades';
import { registerGradeSheet } from './api/grade-sheet';
import { registerResults } from './api/results';
import { registerReportCard } from './api/report-card';
import { registerStatistics } from './api/statistics';
import { registerSetup } from './api/setup';
import { registerHierarchy } from './api/hierarchy';
import { registerStaff } from './api/staff';
import { registerAnnouncements } from './api/announcements';
import { registerClasses } from './api/classes';
import { registerLicence } from './api/licence';
import { registerBackup } from './api/backup';
import { registerServerMode } from './api/server-mode';
import { applyPendingRestore, startAutoBackup } from './backup/backup';
import { registerLevels } from './api/levels';
import { registerFees } from './api/fees';

export interface EngineOptions {
  /** Folder holding the encrypted database, its key and the signing secret. */
  dataDir: string;
  /** Extra browser origins allowed to call the engine (the school server's own address in server mode). */
  extraOrigins?: string[];
  /** Make a daily backup in the background. On by default; set EDUIGNITE_AUTO_BACKUP=off or pass false to disable (tests do). */
  autoBackup?: boolean;
}

export interface Engine {
  db: Db;
  server: http.Server;
  secret: string;
  router: Router;
  close(): Promise<void>;
}

export function buildRouter(dataDir?: string, port = 34614): Router {
  const router = new Router();
  registerAuth(router);
  registerSchools(router);
  registerLists(router);
  registerPeople(router);
  registerStudents(router);
  registerAttendance(router);
  registerGrades(router);
  registerGradeSheet(router);
  registerResults(router);
  registerReportCard(router);
  registerStatistics(router);
  registerSetup(router);
  registerHierarchy(router);
  registerStaff(router);
  registerAnnouncements(router);
  registerClasses(router);
  registerLicence(router);
  registerLevels(router);
  registerFees(router);
  registerBackup(router, dataDir);
  registerServerMode(router, port);
  registerShell(router);
  return router;
}

/** Opens the database and builds the HTTP server. Does not listen: the caller chooses the port and address. */
export function createEngine(options: EngineOptions): Engine {
  applyPendingRestore(options.dataDir);
  const db = openDatabase({ dbPath: path.join(options.dataDir, 'school.sqlite'), keyFilePath: path.join(options.dataDir, 'school.key') });
  const secret = loadSecret(path.join(options.dataDir, 'token.secret'));
  const router = buildRouter(options.dataDir, Number(process.env.EDUIGNITE_ENGINE_PORT || 34614));
  const server = createHttpServer({ db, secret, router, extraOrigins: options.extraOrigins });
  const autoBackup = options.autoBackup ?? process.env.EDUIGNITE_AUTO_BACKUP !== 'off';
  const stopAutoBackup = autoBackup ? startAutoBackup(db, options.dataDir, { log: (m) => console.log(`[engine] ${m}`) }) : () => undefined;
  return {
    db, server, secret, router,
    close: () => new Promise<void>((resolve) => { stopAutoBackup(); server.close(() => { db.close(); resolve(); }); }),
  };
}
