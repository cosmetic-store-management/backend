/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "warn",
      comment: "Tránh circular dependency giữa các module",
      from: {},
      to: { circular: true },
    },
    {
      name: "domain-must-be-pure",
      severity: "error",
      comment: "Tầng domain/ không được phụ thuộc vào controller, route, repository hoặc Mongoose/Prisma",
      from: { path: "^src/contexts/.*/domain/" },
      to: {
        path: "(controller|route|repository)\\.ts$|mongoose|@prisma/client",
      },
    },
    {
      name: "no-cross-context-models",
      severity: "warn",
      comment: "Không import trực tiếp models/ của Bounded Context khác",
      from: { path: "^src/contexts/([^/]+)/" },
      to: {
        path: "^src/contexts/([^/]+)/.*/models/",
        pathNot: "^src/contexts/$1/",
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
  },
};
