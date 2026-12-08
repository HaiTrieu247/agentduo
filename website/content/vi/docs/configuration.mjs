export default ({ c, link, code, ex, p, ul, table, note, h3 }) => ({
  title: "Cấu hình",
  description: "Cấu hình của AgentDuo nằm ở đâu, các file ghi đè nhau thế nào, cách đổi cài đặt từ chat hoặc ứng dụng desktop, và khi nào thay đổi có hiệu lực, kể cả với team và research.",
  lead: p("AgentDuo đọc các file YAML: giá trị mặc định có sẵn, user config dùng cho mọi workspace, và project config cho từng workspace. Chat, Settings của ứng dụng desktop và VS Code cùng sửa những file này, và mỗi thay đổi cho biết khi nào nó đến được với công việc đang chạy."),
  sections: [
    {
      id: "files",
      title: "Cấu hình nằm ở đâu",
      html: `${table({
  caption: "Các file cấu hình",
  head: ["Lớp", "Vị trí", "Áp dụng cho"],
  rows: [
    ["Mặc định có sẵn", "Trong chính AgentDuo (" + link("docs/config-reference", "mọi key và giá trị mặc định") + ")", "Mọi thứ"],
    ["User config", c("~/.config/agentduo/config.yaml") + "; " + c("$XDG_CONFIG_HOME/agentduo/config.yaml") + " khi biến đó được đặt; " + c("%APPDATA%\\agentduo\\config.yaml") + " trên Windows", "Mọi workspace, và các cuộc trò chuyện không thuộc project nào"],
    ["Project config", c("<workspace>/.agentduo/config.yaml") + ", hoặc file chỉ định bằng " + c("--config PATH"), "Một workspace"],
  ],
})}
${ul([
  `Key nào cũng là tùy chọn: chỉ ghi những key bạn muốn đổi. ${c("duo init")} tạo ${c(".agentduo/config.yaml")} với mọi dòng đều được comment, cùng ${c(".agentduo/.gitignore")} để thư mục runs không vào Git.`,
  `${c("--config PATH")} thay cho file của project, không thay user config: user config vẫn được đọc trước.`,
  "Terminal, ứng dụng desktop và extension VS Code đọc cùng các file này, nên một cài đặt lưu ở nơi này cũng có hiệu lực ở nơi kia.",
  `Một key viết sai hoặc không tồn tại sẽ gây cảnh báo và bị bỏ qua. Một giá trị sai kiểu là lỗi, kèm tên file; ${c("duo doctor")} kiểm tra cấu hình mà không gọi model nào.`,
])}`,
    },
    {
      id: "order",
      title: "Giá trị nào thắng",
      html: `${p("Lớp sau thắng lớp trước:")}
${code("built-in defaults  <  user config  <  project config (or --config)  <  this session", { label: "Thứ tự ghi đè" })}
${p("“This session” là một thay đổi trong chat không kèm " + c("--save") + " hay " + c("--global") + ", hoặc một thay đổi trong ứng dụng desktop với <em>Until app closes</em>. Nó kéo dài đến khi chat hoặc ứng dụng đóng lại.")}
${h3("merge-rules", "Các lớp được gộp thế nào")}
${ul([
  `<strong>Mapping</strong> được gộp theo từng key: một file project chỉ đặt ${c("claude.model")} vẫn giữ phần còn lại của ${c("claude")} từ user config.`,
  `<strong>${c("role_args")}</strong>, ${c("role_models")} và ${c("role_efforts")} được gộp theo từng bước, nên mục ${c("implementer")} ở user config vẫn còn khi project đặt mục ${c("planner")}.`,
  `<strong>List</strong> (${c("args")}, ${c("gates")}, ${c("blocking_severities")}, ${c("team.members")}, ${c("research.members")}) thay hẳn giá trị trước: ${c("claude.args: [--strict-mcp-config]")} trong project sẽ bỏ các flag mà user config liệt kê ở đó, và ${c("team.members")} của project là toàn bộ team.`,
  `${c("team.levels")} và ${c("team.roles")} được gộp theo từng cấp và từng vai trò. ${c("team.roles.<role>: null")} ở một lớp sẽ bỏ vai trò đó, kể cả vai trò có sẵn của AgentDuo.`,
  `Một key không có nội dung (chỉ ${c("codex:")} hay ${c("gates:")}) giữ nguyên giá trị trước.`,
  `${c("null")} là một giá trị thực sự: ${c("model: null")} trong file project nghĩa là “để CLI quyết định” và che mất model đặt trong user config. Muốn kế thừa thì bỏ hẳn key đó đi.`,
])}
${code(`# ~/.config/agentduo/config.yaml
claude:
  role_args:
    implementer: [--permission-mode, acceptEdits]

# .agentduo/config.yaml
claude:
  model: opus
  role_args:
    planner: [--permission-mode, plan]

# in effect: model opus, and both role_args entries`, { lang: "yaml", label: "Hai lớp" })}`,
    },
    {
      id: "chat-settings",
      title: "Đổi cài đặt từ chat",
      html: `${p("Chat có các lệnh cài đặt của Claude Code và Codex. Mỗi lệnh chỉ đổi flag trong " + c("claude") + " hoặc " + c("codex") + ", không gì khác. " + c("/settings claude …") + " và " + c("/settings codex …") + " là dạng chuẩn; " + c("/claude …") + " và " + c("/codex …") + " là lối tắt, chỉ được hiểu là cài đặt khi các từ khớp đúng một cài đặt (nếu không, chúng là câu hỏi gửi cho agent đó).")}
${table({
  caption: "Các lệnh cài đặt trong chat",
  head: ["Lệnh", "Thay đổi gì trong config"],
  rows: [
    ["Shift+Tab, " + c("/mode manual|acceptEdits|auto"), c("--permission-mode") + " trong " + c("claude.role_args.implementer") + " (Claude trong chat và ở bước implement của pipeline)"],
    [c("/claude model <name|default>"), c("claude.model")],
    [c("/claude effort low|medium|high|xhigh|max|default"), c("--effort") + " trong " + c("claude.args")],
    [c("/claude permissions [allow|deny|remove <rule>]"), c("--allowedTools") + " / " + c("--disallowedTools") + " trong " + c("claude.args")],
    [c("/claude add-dir <path>"), c("--add-dir") + " trong " + c("claude.args")],
    [c("/codex model <name|default> [effort]"), c("codex.model") + ", và " + c("-c model_reasoning_effort=…") + " trong " + c("codex.args")],
    [c("/codex permissions read-only|auto|full-access|default"), c("--sandbox") + " trong " + c("codex.args") + "; " + c("full-access") + " cần thêm " + c("--yes")],
    [c("/config"), "Hiển thị cả hai agent đang chạy với gì, và " + c("--save") + ", " + c("--global") + " ghi vào file nào"],
  ],
})}
${h3("save-global", "--save và --global")}
${ul([
  `Không có flag, thay đổi chỉ có hiệu lực trong chat này.`,
  `${c("--save")} ghi nó vào project config (${c(".agentduo/config.yaml")}, hoặc file ${c("--config")}).`,
  `${c("--global")} ghi nó vào user config, cho mọi workspace. Thay đổi được áp lên riêng file đó, nên không có gì từ config của workspace này bị ghi theo.`,
  `Nếu project config cũng đặt key đó, project vẫn thắng ở đó: chat sẽ báo cho bạn. ${c("--save --global")} ghi cả hai file.`,
  "Khi ghi file, comment và mọi key khác được giữ nguyên.",
])}
${code("/claude model opus --save\n/codex model gpt-5.5 high --global\n/mode acceptEdits --save --global", { label: "duo" })}
${p("Mọi lệnh và tùy chọn của chúng: " + link("docs/slash-commands", "Lệnh slash") + ".")}`,
    },
    {
      id: "when-it-applies",
      title: "Khi nào thay đổi có hiệu lực",
      html: `${p("Mỗi cài đặt thuộc loại <em>next call</em> hoặc <em>next run</em>. Sự khác biệt chỉ quan trọng với công việc đang chạy: một lượt chạy pipeline, một cuộc thảo luận, hoặc một lượt chạy bạn resume.")}
${table({
  caption: "Khi nào cài đặt có hiệu lực",
  head: ["Loại", "Cài đặt", "Đến được"],
  rows: [
    ["Next call", "model, effort, permission mode, rule allow và deny, " + c("add_dirs") + " (" + c("--add-dir") + "), " + c("args") + ", " + c("role_args") + ", " + c("role_models") + ", " + c("role_efforts") + ", " + c("bin") + ", " + c("max_budget_usd") + ", " + c("permission_prompts") + ", " + c("clarification.enabled") + ", " + c("display.usage_summary") + "; và model, effort, args của một thành viên team hay research (" + link("docs/configuration#crew", "bên dưới") + ")", "Lần gọi kế tiếp của agent, kể cả bước kế tiếp của một lượt chạy đang diễn ra; " + c("config.json") + " đã lưu của lượt chạy được cập nhật, nên resume vẫn giữ nó"],
    ["Next run", c("agents.*") + " (ai làm builder, ai làm verifier), mọi " + c("pipeline.*") + " (chế độ, việc duyệt plan, số vòng của mỗi chế độ), mọi " + c("limits.*") + " (kể cả ngân sách của lượt chạy), " + c("research.max_parallel") + ", mọi " + c("research.limits.*") + " và " + c("research.sources.*") + "; và thành phần của team hay team research (" + c("team.*") + ", " + c("research.members") + ")", "Chỉ công việc bắt đầu sau thay đổi: lượt chạy, câu hỏi hoặc cuộc thảo luận kế tiếp. Lượt chạy đang diễn ra, cuộc thảo luận đang dở và lượt chạy được resume giữ giá trị lúc chúng bắt đầu"],
  ],
})}
${p("Một lượt chạy không bao giờ đổi agent, chế độ hay giới hạn vì một cài đặt: chế độ của nó chỉ đi lên theo các tín hiệu của chính lượt chạy. Khi chat resume một lượt chạy đã dừng, nó bắt đầu từ " + c("config.json") + " của chính lượt chạy đó rồi áp lại các thay đổi next-call của chat lên trên; thay đổi next-run không bao giờ được áp lại. Những key không cài đặt nào thay đổi, như " + c("gates") + " và " + c("quality_gates") + ", cũng giữ như lúc lượt chạy bắt đầu.")}
${h3("crew", "Lượt chạy team và research")}
${ul([
  "Một lượt chạy team hay research giữ thành phần lúc nó bắt đầu: ai đảm nhận vai trò nào, trên CLI nào, ở cấp nào và trong nhóm nào, cùng các vai trò, giới hạn và các key khác của team. Thay đổi những thứ đó chỉ đến với các lượt chạy mới.",
  "Model, effort và args của mỗi thành viên theo cấu hình đang có hiệu lực, từ lần gọi kế tiếp của thành viên đó: giá trị riêng của nó trong " + c("team.members") + " hoặc " + c("research.members") + ", nếu không thì giá trị của cấp nó trong " + c("team.levels") + ". Điều này áp dụng cho thành viên có cùng tên, vai trò và CLI ở cả hai bên; chat cho biết lượt chạy nhận gì và giữ gì (thành viên được thêm, bị bỏ, hay chuyển sang vai trò hoặc CLI khác thì chờ một lượt chạy mới). Lượt chạy ghi lại những gì nó đã nhận, nên resume vẫn giữ.",
  "Thay đổi lưu trong Settings của ứng dụng desktop đến ngay với lượt chạy đang diễn ra; thay đổi sửa tay trong file được nhận khi lượt chạy bắt đầu hoặc được resume trong một chat.",
  c("research.members") + " được sửa nguyên cả list: trong file, hoặc trong Settings → Configuration → Research của ứng dụng desktop (<em>Reset</em> xóa list khỏi file đó, để list của file kia, hoặc của AgentDuo, có hiệu lực lại). List không thể bắt đầu một lượt chạy research sẽ bị từ chối và không gì được ghi. Settings → Team làm tương tự với team.",
  "Các key " + c("research.*") + " còn lại (" + c("max_parallel") + ", " + c("limits.*") + ", " + c("sources.*") + ") là next run: lượt chạy research đang diễn ra hay được resume giữ giá trị của riêng nó.",
])}
${p("Mọi key và kiểu của nó: " + link("docs/config-reference#team", "team") + " và " + link("docs/config-reference#research", "research") + " trong phần tham chiếu; các chế độ hoạt động ra sao: " + link("docs/team", "Chế độ team") + ", " + link("docs/research", "Chế độ research") + ".")}
${h3("questions-usage", "Câu hỏi và dòng tổng kết mức dùng")}
${ul([
  c("clarification.enabled") + " (mặc định " + c("true") + ") là next call: khi tắt, các agent thôi hỏi bạn từ lần gọi kế tiếp, kể cả trong một lượt chạy đang diễn ra. Nó tách biệt với " + c("claude.permission_prompts") + ". Xem thêm " + link("docs/questions", "Câu hỏi từ agent") + ".",
  c("display.usage_summary") + " (mặc định " + c("false") + ") là next call: khi bật, chat thêm một dòng về những gì mỗi CLI đã dùng khi một lượt chạy pipeline xong hoặc dừng, một " + c("/discuss") + " kết thúc, hoặc một lượt chạy team hay research dừng. Trong ứng dụng desktop, nó nằm ở Settings → General → Token usage, được lưu cho mọi project.",
])}
${h3("resume-config", "File config và duo resume")}
${p(c("duo resume") + " trong terminal tiếp tục một lượt chạy với config lúc nó bắt đầu, nên sửa " + c("config.yaml") + " không ảnh hưởng gì. Thêm " + c("--reload-config") + " để dùng các file hiện tại. Thay đổi trong cài đặt riêng của Claude Code hay Codex thì có hiệu lực trong cả hai trường hợp. Xem thêm " + link("docs/decisions-resume", "Quyết định và resume") + ".")}`,
    },
    {
      id: "desktop-settings",
      title: "Settings trong ứng dụng desktop",
      html: `${p("Mở Settings bằng biểu tượng bánh răng ở cuối sidebar. <em>Configuration</em> sửa cùng các key như trong file, mỗi nhóm một tab:")}
${table({
  caption: "Các tab Configuration",
  head: ["Tab", "Key", "Hiệu lực"],
  rows: [
    ["Claude Code", c("claude.model") + ", " + c("claude.permission_prompts") + ", " + c("claude.max_budget_usd") + ", " + c("claude.args") + "; trong <em>Advanced</em> có " + c("claude.bin") + " và " + c("role_args") + " của từng bước", "Next call"],
    ["Codex", c("codex.model") + ", " + c("codex.args") + "; trong <em>Advanced</em> có " + c("codex.bin") + " và " + c("role_args") + " của từng bước", "Next call"],
    ["Workflow roles", "<em>Pipeline mode</em> và <em>Plan approval</em> (" + c("pipeline.mode") + ", " + c("pipeline.plan_approval") + "), cùng " + c("clarification.enabled") + "; <em>Rounds per mode</em> (" + c("pipeline.modes.*") + "); trong <em>Builder and verifier</em>, CLI đảm nhận mỗi bên (" + c("agents.*") + ") và model, effort của từng bước của bên đó (<em>Planning: model</em>, <em>Plan check: effort</em>…: " + c("role_models") + ", " + c("role_efforts") + ")", "Next run; model và effort của một bước, cùng " + c("clarification.enabled") + ": next call"],
    ["Rounds & limits", "Mọi " + c("limits.*") + ", chia thành Rounds, Time, Size và Budget per pipeline run (" + c("limits.max_run_*") + ")", "Next run"],
    ["Research", "Ai đảm nhận mỗi vai trò research (" + c("research.members") + ", sửa và lưu nguyên cả list), " + c("research.max_parallel") + ", mọi " + c("research.limits.*") + " (Rounds, Experiments, Paper) và " + c("research.sources.*"), "Next run; model, effort và args của một thành viên: next call"],
  ],
})}
${p("Còn hai nơi khác sửa cấu hình: Settings → Team (thành viên, vai trò, cấp và " + c("team.max_parallel") + " của team, lưu nguyên cả khối; " + link("docs/team", "Chế độ team") + "), và Settings → General → Token usage (" + c("display.usage_summary") + ", cho mọi project).")}
${p("Ở trên cùng, <em>Apply changes to</em> chọn nơi lưu thay đổi. Thay đổi được lưu ngay.")}
${table({
  caption: "Phạm vi của Settings",
  head: ["Phạm vi", "Ghi vào", "Đến được"],
  rows: [
    ["All projects", "User config", "Mọi project, và các cuộc trò chuyện ngoài project; project nào tự đặt giá trị riêng thì vẫn thắng ở đó"],
    ["This project", c(".agentduo/config.yaml") + " của project", "Chỉ project đó"],
    ["Until app closes", "Không file nào", "Chỉ các cuộc trò chuyện đang mở của project này, đến khi ứng dụng đóng (cần có một cuộc trò chuyện đang mở)"],
  ],
})}
${ul([
  "Mỗi giá trị cho biết nó đến từ đâu (mặc định, all projects, this project, until the app closes), và cảnh báo khi project ghi đè user config của bạn.",
  `<em>Reset</em> xóa key khỏi file đó để nó kế thừa lại. Nó không bao giờ ghi ${c("null")}, vì ${c("null")} nghĩa là giá trị mặc định có sẵn và sẽ che mất user config.`,
  "Thay đổi nào làm cấu hình không hợp lệ thì không được ghi. Một file không phải YAML hợp lệ được để nguyên: Settings hiển thị lỗi cùng dòng của nó, và mở file cho bạn.",
  `Các tùy chọn thêm từ menu (reasoning effort, permission mode hoặc sandbox, tool được cho phép và bị cấm, thư mục bổ sung…) được ghi thành flag trong ${c("args")}; <em>Other flag…</em> nhận mọi flag khác.`,
  `${c("paths.runs_dir")} được hiển thị trong <em>Data &amp; storage</em> nhưng không sửa ở đó được: workspace lock nằm trong thư mục này. Hãy sửa nó trong file khi mọi AgentDuo đã đóng.`,
  "Thay đổi trong Settings, hay được lưu từ một chat, cũng đến được các chat đang mở của những project khác.",
])}`,
    },
    {
      id: "vscode",
      title: "VS Code",
      html: `${ul([
  `Bảng <em>Settings</em> của chat thay đổi những gì các lệnh cài đặt của chat thay đổi. Hai ô bên dưới lưu thay đổi vào ${c(".agentduo/config.yaml")} hoặc vào user config, như ${c("--save")} và ${c("--global")}.`,
  `<em>agentduo: Open Configuration</em> mở ${c(".agentduo/config.yaml")}.`,
  `VS Code chỉ có một cài đặt riêng, ${c("agentduo.nodePath")}: bản Node (22.12 trở lên) chạy engine của AgentDuo. Agent, model và quyền nằm trong các file config.`,
])}`,
    },
    {
      id: "examples",
      title: "Ví dụ",
      html: `${p("Model và effort chỉ cho các lần gọi của AgentDuo; cài đặt Claude Code và Codex của riêng bạn không đổi:")}
${ex("config/models.yaml", { label: ".agentduo/config.yaml" })}
${p("Những lượt chạy không ai theo dõi, khi Claude không thể hỏi:")}
${ex("config/unattended.yaml", { label: ".agentduo/config.yaml" })}
${note(p("AgentDuo không tự thêm rule quyền nào. Mỗi agent được làm gì là do cấu hình CLI của nó và các flag bạn truyền vào: " + link("docs/permissions", "Quyền") + "."))}`,
    },
  ],
  related: ["docs/config-reference", "docs/slash-commands", "docs/permissions", "docs/decisions-resume"],
  next: p(link("docs/config-reference", "Mọi key cấu hình, kèm kiểu và giá trị mặc định →")),
});
