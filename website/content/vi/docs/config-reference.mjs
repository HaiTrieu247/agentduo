export default ({ c, code, link, ex, p, ul, table, note, h3 }) => ({
  title: "Tham chiếu cấu hình",
  description: "Mọi key trong config.yaml của AgentDuo, kèm kiểu, mặc định, tác dụng và khi nào thay đổi có hiệu lực: pipeline, limits và ngân sách, gate, câu hỏi, display, claude, codex, team và research.",
  lead: p("Mọi key AgentDuo đọc, kèm kiểu, giá trị mặc định có sẵn và khi nào một thay đổi đến được với công việc đang chạy. Key nào cũng là tùy chọn; " + link("docs/configuration", "Cấu hình") + " giải thích các file nằm ở đâu và được gộp thế nào."),
  sections: [
    {
      id: "overview",
      title: "Các key cấp cao nhất",
      html: `${table({
  caption: "Các key cấp cao nhất",
  head: ["Key", "Chứa gì"],
  rows: [
    [c("agents"), "CLI nào là builder của pipeline, CLI nào là verifier"],
    [c("pipeline"), "Các chế độ của pipeline, số vòng của chúng, và khi nào bạn duyệt plan"],
    [c("limits"), "Số vòng, số lần thử lại, timeout, kích thước và ngân sách của một lượt chạy"],
    [c("quality_gates"), "Chính sách review: khi nào một lượt chạy là DONE hoặc dừng lại hỏi bạn. Nó không chạy lệnh nào"],
    [c("gates"), "Các lệnh AgentDuo chạy sau mỗi vòng implement (VERIFY)"],
    [c("clarification"), "Các agent có được hỏi bạn hay không"],
    [c("display"), "Chat hiển thị thêm gì ngoài bản thân công việc"],
    [c("claude"), "Cách gọi Claude Code"],
    [c("codex"), "Cách gọi Codex"],
    [c("paths"), "Nơi lưu các lượt chạy và cuộc trò chuyện"],
    [c("team"), "Team mode: các cấp, vai trò, thành viên và giới hạn"],
    [c("research"), "Research mode: thành viên, giới hạn và nơi kiểm tra nguồn"],
  ],
})}
${p("Mỗi key thuộc loại <em>next call</em> (lượt chạy hay cuộc thảo luận đang diễn ra nhận nó từ lần gọi agent kế tiếp) hoặc <em>next run</em> (chỉ công việc bắt đầu sau thay đổi); mỗi phần đều nói rõ. Xem thêm " + link("docs/configuration#when-it-applies", "Khi nào thay đổi có hiệu lực") + ".")}
${p("Các key của pipeline và của hai CLI, đặt ở giá trị mặc định (ngân sách của lượt chạy, " + c("clarification") + ", " + c("display") + ", " + c("team") + " và " + c("research") + " có phần riêng bên dưới):")}
${ex("config/defaults.yaml", { label: "config.yaml" })}
${ul([
  `Key không tồn tại gây cảnh báo và bị bỏ qua. ${c("codex.extra_args")} và ${c("claude.extra_args")} từ agentduo v1 nay là ${c("codex.args")} và ${c("claude.args")}: tên cũ bị bỏ qua, kèm một cảnh báo nói rõ điều đó.`,
  `Key của agentduo 0.19 trở về trước được đọc kèm cảnh báo: ${c("agents.implementer")} thành ${c("agents.builder")}, ${c("agents.code_reviewer")} thành ${c("agents.verifier")}, ${c("pipeline.profile")} thành ${c("pipeline.mode")} (${c("lightweight")} là fast, ${c("standard")} là balanced, ${c("thorough")} là deep), và ${c("safety.pause_before_implement: true")} thành ${c("pipeline.plan_approval: always")}. ${c("agents.planner")}, ${c("agents.plan_reviewer")}, ${c("quality_gates.require_plan_approval")} và ${c("limits.max_review_rounds")} bị bỏ qua, kèm cảnh báo. Lưu hoặc reset một key mới trong Settings của ứng dụng desktop sẽ xóa cách viết cũ khỏi file đó.`,
  `Giá trị sai kiểu là lỗi, kèm tên file. Flag phải là ${c("true")} hoặc ${c("false")}: YAML đọc ${c("yes")} và ${c("no")} thành chuỗi, và chúng bị từ chối.`,
])}`,
    },
    {
      id: "agents",
      title: "agents",
      html: `${p("Mỗi bên nhận " + c("codex") + " hoặc " + c("claude") + ". Hai bên có thể dùng cùng một CLI. Thay đổi áp dụng cho lượt chạy kế tiếp, không bao giờ cho lần đang chạy (" + link("docs/configuration#when-it-applies", "khi nào thay đổi có hiệu lực") + ").")}
${table({
  caption: "Các key của agents",
  head: ["Key", "Mặc định", "Làm gì"],
  rows: [
    [c("agents.builder"), c("claude"), "Lập plan (PLAN) rồi implement (IMPLEMENT) trong cùng một session, và sửa các finding"],
    [c("agents.verifier"), c("codex"), "Viết plan riêng ở chế độ deep (PLAN_PROPOSAL), kiểm tra plan khi chế độ yêu cầu (PLAN_REVIEW), và review code (CODE_REVIEW)"],
  ],
})}
${p("Tên các bước vẫn là key của " + c("role_args") + ", " + c("role_models") + " và " + c("role_efforts") + ": " + c("planner") + " và " + c("implementer") + " cho builder, " + c("plan_reviewer") + " và " + c("code_reviewer") + " cho verifier. Lượt chạy có vòng sửa giậm chân tại chỗ sẽ đổi vai hai bên một lần: " + link("docs/pipeline#switch", "khi vòng sửa giậm chân tại chỗ") + ".")}
${ex("config/codex-builder.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "pipeline",
      title: "pipeline",
      html: `${p("Một lượt chạy pipeline dành bao nhiêu công sức cho plan và review. Mọi key áp dụng cho lượt chạy kế tiếp: lượt chạy giữ chế độ, hai bên và giới hạn của nó, chúng chỉ thay đổi khi chế độ đi lên hoặc khi bạn quyết định. " + link("docs/pipeline#modes", "Chế độ") + " giải thích mỗi chế độ làm gì.")}
${table({
  caption: "Các key của pipeline",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("mode"), c("auto") + ", " + c("fast") + ", " + c("balanced") + " hoặc " + c("deep"), c("auto"), "Chế độ mà các lượt chạy mới bắt đầu. " + c("auto") + " chọn nó từ plan đầu tiên của builder. Chế độ của một lượt chạy chỉ đi lên. " + c("--mode") + " của " + c("duo") + ", " + c("duo run") + " và " + c("duo chat") + ", cùng " + c("/pipeline --mode") + ", chọn chế độ cho các lượt chạy mà chúng bắt đầu"],
    [c("plan_approval"), c("deep") + ", " + c("always") + " hoặc " + c("never"), c("deep"), "Khi nào lượt chạy dừng với " + c("plan_ready") + " và plan cuối, trước mọi dòng code: chỉ ở lượt chạy deep, ở mọi lượt chạy, hoặc không bao giờ"],
    [c("modes.<mode>.plan_versions"), "số nguyên ≥ 1", c("1") + ", " + c("2") + ", " + c("3") + " (fast, balanced, deep)", "Số phiên bản plan trước khi lượt chạy dừng với " + c("max_planning_rounds") + " và hỏi bạn"],
    [c("modes.<mode>.fix_rounds"), "số nguyên ≥ 1", c("1") + ", " + c("2") + ", " + c("3") + " (fast, balanced, deep)", "Số vòng sửa sau một lượt review còn chặn, trước khi lượt chạy dừng với " + c("fix_rounds") + ". Hết vòng thì không gì được bỏ qua"],
  ],
})}
${ex("config/modes.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "limits",
      title: "limits",
      html: `${p("Mọi giới hạn áp dụng cho lượt chạy, cuộc thảo luận hoặc câu hỏi kế tiếp; công việc đang chạy giữ giới hạn lúc nó bắt đầu.")}
${table({
  caption: "Các key của limits",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("max_planning_rounds"), "số nguyên ≥ 1", c("4"), "Chỉ cho team mode: số vòng lập plan trước khi một plan chưa hội tụ được chuyển lên PM. Khi PM trả lời, techlead có thêm chừng ấy vòng nữa (PM có thể hỏi bạn trước). Số phiên bản plan của một lượt chạy pipeline lấy theo chế độ của nó (" + c("pipeline.modes") + ")"],
    [c("max_discussion_rounds"), "số nguyên ≥ 1", c("3"), c("/discuss") + ": số lần review tối đa trước khi Codex viết câu trả lời cuối"],
    [c("max_retries"), "số nguyên ≥ 0", c("1"), "Số lần thử thêm cho một lần gọi agent (của một bước pipeline, hay của một thành viên team hoặc research) bị lỗi, hoặc có câu trả lời không đọc được (được sửa trong cùng session). Lần gọi quá thời gian hoặc im lặng quá lâu tiếp tục trong cùng session mà không tính vào đây, và giới hạn sử dụng không bao giờ được thử lại. Lượt trò chuyện chỉ được thử một lần"],
    [c("max_consecutive_gate_failures"), "số nguyên ≥ 1", c("3"), "Số vòng liên tiếp có required gate thất bại trước khi lượt chạy dừng với " + c("gates_failing")],
    [c("agent_timeout_sec"), "số nguyên ≥ 1", c("1800"), "Thời gian tối đa của một lần gọi agent"],
    [c("agent_idle_timeout_sec"), "số nguyên ≥ 0", c("900"), "Dừng agent không in ra gì trong khoảng thời gian này; " + c("0") + " tắt kiểm tra"],
    [c("gate_timeout_sec"), "số nguyên ≥ 1", c("900"), "Timeout của gate không có " + c("timeout_sec") + " riêng"],
    [c("max_diff_chars"), "số nguyên ≥ 1", c("120000"), "Số ký tự của diff mà verifier nhận khi review; diff dài hơn bị cắt, và verifier được báo"],
    [c("max_gate_output_chars"), "số nguyên ≥ 1", c("6000"), "Số ký tự cuối trong output của mỗi gate được gửi cho các agent"],
  ],
})}
${p("Timeout của agent tạm dừng trong lúc một yêu cầu cấp quyền hay một câu hỏi chờ bạn trả lời.")}
${h3("run-budget", "Ngân sách của một lượt chạy: max_run_*")}
${p("Bốn giới hạn cho cả một lượt chạy, qua mọi pha, vòng và lần thử lại. Mỗi giới hạn tắt (" + c("null") + ") trừ khi được đặt. Lượt chạy pipeline kiểm tra chúng trước mỗi bước và mỗi lần gọi agent; lượt chạy team và research dùng cùng các giới hạn này cho ngân sách của riêng chúng. Khi dùng đến 80% một giới hạn, lượt chạy cảnh báo một lần; khi chạm giới hạn, nó không bắt đầu gì thêm và dừng lại chờ bạn (" + c("budget_exhausted") + " ở pipeline: " + link("docs/decisions-resume#reasons", "lý do một lượt chạy dừng") + "). Đi tiếp (" + c("resume") + " hoặc " + c("revise") + ", hoặc " + c("/resume") + ") cho mỗi giới hạn đã chạm thêm một phần nữa, bằng đúng mức config đặt, hoặc bỏ giới hạn nếu config không còn đặt nó. Lượt chạy giữ ngân sách lúc nó bắt đầu; thay đổi áp dụng cho lượt chạy kế tiếp.")}
${table({
  caption: "Các key ngân sách của lượt chạy",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("max_run_tokens"), "số nguyên ≥ 1 hoặc " + c("null"), c("null"), "Token của mọi lần gọi agent, kể cả các lần thử thất bại hay bị dừng. Chỉ biết được khi lần gọi kết thúc, nên lần gọi vượt giới hạn vẫn chạy xong"],
    [c("max_run_cost_usd"), "số &gt; 0 hoặc " + c("null"), c("null"), "Chi phí mà các CLI báo. Pipeline giới hạn mỗi lần gọi Claude ở phần còn lại (" + c("--max-budget-usd") + "). Codex không báo chi phí: các lần gọi của nó được đếm là chưa có giá và không nằm trong đó, nên hãy giới hạn Codex bằng token hoặc số lần gọi"],
    [c("max_run_agent_calls"), "số nguyên ≥ 1 hoặc " + c("null"), c("null"), "Số lần gọi CLI của agent, kể cả thử lại. Chính xác: không lần gọi nào bắt đầu khi đã vượt"],
    [c("max_run_minutes"), "số nguyên ≥ 1 hoặc " + c("null"), c("null"), "Số phút làm việc, không tính lúc chờ bạn. Không bước hay lần gọi nào bắt đầu khi đã vượt; lần gọi đang chạy thì chạy xong"],
  ],
})}
${code("limits:\n  max_run_tokens: 2000000\n  max_run_cost_usd: 10\n  max_run_agent_calls: 40\n  max_run_minutes: 90", { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "quality-gates",
      title: "quality_gates",
      html: `${p("Chính sách review. Các key này quyết định khi nào một lượt chạy là DONE, quay lại builder, hay dừng lại hỏi bạn. Chúng không chạy lệnh nào; lệnh nằm trong " + c("gates") + ". Lượt chạy giữ chính sách lúc nó bắt đầu (" + c("config.json") + " của nó); thay đổi áp dụng cho lượt chạy kế tiếp.")}
${table({
  caption: "Các key của quality_gates",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("require_tests_pass"), "boolean", c("true"), "Một required gate thất bại khiến lượt chạy chưa thể DONE và đưa việc trở lại builder"],
    [c("require_codex_approval"), "boolean", c("true"), "Verifier phải duyệt. Tên này có từ trước: nó áp dụng cho bất kỳ agent nào làm verifier"],
    [c("stop_on_critical_issue"), "boolean", c("true"), "Một finding critical dừng lượt chạy với " + c("critical_finding") + " và hỏi bạn"],
    [c("blocking_severities"), "list gồm " + c("critical") + ", " + c("high") + ", " + c("medium") + ", " + c("low"), c("[critical, high]"), "Finding và issue của plan ở các mức này chặn việc duyệt; review của team và research dùng cùng list này. Là list: nó thay hẳn giá trị trước"],
    [c("review_on_gate_failure"), "boolean", c("false"), "Vẫn review một vòng dù có required gate thất bại, ở mọi chế độ (deep luôn làm vậy)"],
  ],
})}
${ex("config/review-policy.yaml", { label: ".agentduo/config.yaml" })}
${p("Các key này quyết định kết thúc một lượt chạy ra sao: " + link("docs/pipeline#review", "Code review") + ".")}`,
    },
    {
      id: "gates",
      title: "gates",
      html: `${p("Danh sách lệnh AgentDuo chạy trong workspace, qua shell, sau mỗi vòng implement (bước VERIFY). Team cũng chạy chúng, như một lần kiểm tra thêm cho mỗi task và cho phần việc đã gộp. Mặc định: không có, và lượt chạy đi thẳng từ IMPLEMENT sang CODE_REVIEW. Lượt chạy giữ các gate lúc nó bắt đầu; thay đổi áp dụng cho lượt chạy kế tiếp.")}
${table({
  caption: "Các trường của một gate",
  head: ["Trường", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("name"), "chuỗi, bắt buộc", "—", "Tên gate trong report và log; không trùng trong " + c("gates")],
    [c("command"), "chuỗi, bắt buộc", "—", "Lệnh cần chạy; gate đạt khi lệnh thoát với mã 0"],
    [c("required"), "boolean", c("true"), "Required gate thất bại thì việc quay lại builder; gate không bắt buộc chỉ được báo cáo"],
    [c("timeout_sec"), "số nguyên ≥ 1", c("limits.gate_timeout_sec"), "Timeout của gate này"],
  ],
})}
${p("Trường nào khác đều là lỗi. " + c("gates") + " là list, nên list của project thay hẳn list của user config.")}
${ex("config/gates.yaml", { label: ".agentduo/config.yaml" })}
${note(p(c("gates") + " là các lệnh được chạy; " + c("quality_gates") + " là chính sách review, không chạy gì. Xem thêm " + link("docs/pipeline#gates", "Command gate") + "."))}`,
    },
    {
      id: "clarification",
      title: "clarification",
      html: `${table({
  caption: "Các key của clarification",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("clarification.enabled"), "boolean", c("true"), "Các agent được hỏi bạn những câu hỏi có lựa chọn khi có người trả lời được: Claude trong một lượt chat hay một bước pipeline, và planner của pipeline giữa các lượt của nó. " + c("false") + ": chúng không bao giờ hỏi, và planner viết plan với các giả định của nó ở dạng câu hỏi mở. Độc lập với " + c("claude.permission_prompts") + ": một câu trả lời không bao giờ cho phép một công cụ. Lượt chạy team và research không đọc key này. Có hiệu lực từ lần gọi kế tiếp"],
  ],
})}
${p("Câu hỏi đến với bạn thế nào, và cách trả lời sau (" + c("duo resume --answers") + "): " + link("docs/questions", "Câu hỏi từ agent") + ".")}`,
    },
    {
      id: "display",
      title: "display",
      html: `${table({
  caption: "Các key của display",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("display.usage_summary"), "boolean", c("false"), c("true") + ": khi một lượt chạy pipeline xong hoặc dừng, một " + c("/discuss") + " kết thúc, hoặc một lượt chạy team hay research dừng, chat thêm một dòng về những gì mỗi CLI đã dùng (token và chi phí của Claude, token của Codex; Codex không báo chi phí). Dòng của team hay research tính đoạn chạy kể từ lần dừng trước, kèm tổng của cả lượt chạy khi đã có một đoạn trước đó. Khi tắt, tổng theo từng CLI vẫn hiển thị. Có hiệu lực từ lần gọi kế tiếp"],
  ],
})}
${p("Trong ứng dụng desktop, đó là <em>Usage summary</em> trong Settings → General → Token usage, được lưu cho mọi project.")}`,
    },
    {
      id: "claude",
      title: "claude",
      html: `${p("Mọi key ở đây có hiệu lực từ lần gọi kế tiếp, kể cả trong một lượt chạy đang diễn ra.")}
${table({
  caption: "Các key của claude",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("bin"), "chuỗi", c("claude"), "File thực thi: một tên được tìm trên PATH, hoặc một đường dẫn"],
    [c("model"), "chuỗi hoặc " + c("null"), c("null"), "Truyền dưới dạng " + c("--model") + "; " + c("null") + " để cài đặt riêng của Claude Code quyết định"],
    [c("max_budget_usd"), "số &gt; 0 hoặc " + c("null"), c("null"), "Truyền dưới dạng " + c("--max-budget-usd") + ": Claude dừng một lần gọi sẽ tốn nhiều hơn mức này"],
    [c("permission_prompts"), c("ask") + " hoặc " + c("deny"), c("ask"), c("ask") + " chuyển yêu cầu cấp quyền của Claude đến bạn khi có người trả lời được; " + c("deny") + " không bao giờ hỏi, và Claude từ chối những gì cài đặt của nó không cho phép"],
    [c("args"), "list chuỗi", c("[]"), "Flag cho mọi lần gọi Claude. Là list: nó thay giá trị trước đó. " + c("--no-session-persistence") + " ở đây tắt các session mà pipeline tiếp tục; AgentDuo tự thêm flag này vào mọi lần gọi mà nó sẽ không tiếp tục"],
    [c("role_args"), "mapping từ bước sang list chuỗi", c("{}"), "Flag cho các lần gọi pipeline của một bước (" + c("planner") + ", " + c("plan_reviewer") + ", " + c("implementer") + ", " + c("code_reviewer") + "), đặt sau " + c("args") + ". Được gộp theo từng bước giữa các file. Lần gọi trò chuyện chỉ nhận " + c("--permission-mode") + " của implementer"],
    [c("role_models"), "mapping từ bước sang chuỗi hoặc " + c("null"), c("{}"), "Model của một bước khi Claude đảm nhận bước đó, thay cho " + c("model")],
    [c("role_efforts"), "mapping từ bước sang " + c("low") + ", " + c("medium") + ", " + c("high") + ", " + c("xhigh") + ", " + c("max") + " hoặc " + c("null"), c("{}"), "Effort của một bước khi Claude đảm nhận bước đó. Bước không đặt effort (ở đây, trong " + c("args") + " hay trong " + c("role_args") + " của nó) chạy với effort của chế độ"],
  ],
})}
${p("Các lệnh cài đặt trong chat ghi " + c("--effort") + ", " + c("--allowedTools") + ", " + c("--disallowedTools") + " và " + c("--add-dir") + " vào " + c("claude.args") + ", còn " + c("/mode") + " ghi " + c("--permission-mode") + " vào " + c("claude.role_args.implementer") + ".")}`,
    },
    {
      id: "codex",
      title: "codex",
      html: `${p("Mọi key ở đây có hiệu lực từ lần gọi kế tiếp, kể cả trong một lượt chạy đang diễn ra.")}
${table({
  caption: "Các key của codex",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("bin"), "chuỗi", c("codex"), "File thực thi: một tên được tìm trên PATH, hoặc một đường dẫn"],
    [c("model"), "chuỗi hoặc " + c("null"), c("null"), "Truyền dưới dạng " + c("--model") + "; " + c("null") + " để " + c("~/.codex/config.toml") + " quyết định"],
    [c("args"), "list chuỗi", c("[]"), "Flag cho mọi lần gọi Codex. Là list: nó thay giá trị trước đó. " + c("--ephemeral") + " ở đây tắt các session mà pipeline tiếp tục; AgentDuo tự thêm flag này vào mọi lần gọi mà nó sẽ không tiếp tục"],
    [c("role_args"), "mapping từ bước sang list chuỗi", c("{}"), "Flag cho các lần gọi pipeline của một bước, đặt sau " + c("args") + ". Được gộp theo từng bước giữa các file. Lần gọi trò chuyện không nhận chúng"],
    [c("role_models"), "mapping từ bước sang chuỗi hoặc " + c("null"), c("{}"), "Model của một bước khi Codex đảm nhận bước đó, thay cho " + c("model")],
    [c("role_efforts"), "mapping từ bước sang " + c("minimal") + ", " + c("low") + ", " + c("medium") + ", " + c("high") + ", " + c("xhigh") + ", " + c("max") + " hoặc " + c("null"), c("{}"), "Reasoning effort của một bước khi Codex đảm nhận bước đó. Bước không đặt effort (ở đây, trong " + c("args") + " hay trong " + c("role_args") + " của nó) chạy với effort của chế độ"],
  ],
})}
${p(c("/codex model <name> <effort>") + " ghi " + c("-c model_reasoning_effort=<effort>") + " vào " + c("codex.args") + ", còn " + c("/codex permissions") + " ghi " + c("--sandbox") + ". " + c("codex exec") + " chỉ đọc trừ khi được cấu hình khác, nên Codex làm builder cần " + c("codex.role_args.implementer: [--sandbox, workspace-write]") + " hoặc một sandbox đặt trong config riêng của Codex.")}`,
    },
    {
      id: "paths",
      title: "paths",
      html: `${table({
  caption: "Các key của paths",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("runs_dir"), "chuỗi không rỗng", c(".agentduo/runs"), "Nơi chứa các lượt chạy, cuộc trò chuyện và workspace lock. Tương đối so với workspace; " + c("~") + " là thư mục home của bạn"],
  ],
})}
${p("Chỉ đổi nó khi mọi AgentDuo đã đóng: workspace lock nằm ở đó. Ứng dụng desktop hiển thị nhưng không sửa nó. Bên trong có gì: " + link("docs/data-diagnostics#run-files", "File của lượt chạy") + ".")}`,
    },
    {
      id: "team",
      title: "team",
      html: `${p("Team mode (" + c("/team") + ", " + c("duo team") + "): ai trong team, ở cấp (level) nào, và các giới hạn của team. Team hoạt động ra sao: " + link("docs/team", "Chế độ team") + ". Một lượt chạy team giữ thành phần và các key này như lúc bắt đầu; chỉ model, effort và args của mỗi thành viên theo cấu hình, từ lần gọi kế tiếp của thành viên đó (" + link("docs/configuration#crew", "lượt chạy team và research") + "). Team cũng dùng " + c("limits.max_planning_rounds") + ", " + link("docs/config-reference#run-budget", "ngân sách của lượt chạy") + ", " + c("gates") + " và " + c("quality_gates.blocking_severities") + ".")}
${table({
  caption: "Các key của team",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng", "Hiệu lực"],
  rows: [
    [c("team.id"), "tên", c("default"), "Tên của team cho những gì nó giữ qua các lượt chạy: các quy tắc của nó (" + c("RULES.md") + "). Các team của một workspace có cùng id thì dùng chung. Lượt chạy giữ team lúc nó bắt đầu", "Next run"],
    [c("team.levels.<level>"), "mapping", c("junior") + ", " + c("mid") + ", " + c("senior"), "Một cấp: " + c("can_review") + ", và model, effort cho mỗi CLI. Được gộp theo từng cấp đè lên mặc định, và mặc định giữ nguyên thứ tự: " + c("junior") + ", " + c("mid") + " và " + c("senior") + " luôn xếp thấp nhất, còn một cấp do bạn thêm xếp trên " + c("senior") + " dù bạn viết nó ở đâu. Thành viên research cũng dùng các cấp này", c("can_review") + ": next run; model, effort: next call"],
    [c("team.levels.<level>.can_review"), "boolean", c("false") + " (" + c("senior") + ": " + c("true") + ")", "Thành viên ở cấp này review code của thành viên ở cấp không được review; code của chính họ do techlead review", "Next run"],
    [c("team.levels.<level>.claude") + ", " + c(".codex"), "mapping gồm " + c("model") + " và " + c("effort") + " (mỗi cái là một giá trị hoặc " + c("null") + ")", "junior: " + c("sonnet") + ", " + c("low") + "; mid: " + c("sonnet") + ", " + c("medium") + "; senior: " + c("opus") + ", " + c("high") + " (Codex: cùng các mức effort, không có model)", "Model và effort của thành viên ở cấp này trên CLI đó, trừ khi thành viên tự đặt; không có hoặc " + c("null") + ": theo cài đặt riêng của CLI", "Next call"],
    [c("team.roles.<role>"), "mapping gồm " + c("kind") + " và " + c("description") + ", hoặc " + c("null"), c("pm") + " (pm), " + c("techlead") + " (lead), " + c("dev") + " (worker), " + c("qa") + " (checker)", "Các vai trò của team. Được gộp theo từng vai trò giữa các file; " + c("null") + " bỏ một vai trò, kể cả vai trò có sẵn của AgentDuo", "Next run"],
    [c("team.roles.<role>.kind"), c("pm") + ", " + c("lead") + ", " + c("worker") + " hoặc " + c("checker"), "—", c("pm") + " nói chuyện với bạn; " + c("lead") + " lập plan, review, phân loại và gộp; " + c("worker") + " nhận task; " + c("checker") + " viết và chạy test", "Next run"],
    [c("team.roles.<role>.description"), "một dòng, tối đa 300 ký tự", "không có", "Vai trò làm gì. Mọi prompt của team hiển thị nó sau các thành viên của vai trò, để techlead giao cho vai trò đúng phần việc của nó", "Next run"],
    [c("team.members"), "list thành viên", "năm thành viên (bên dưới)", "Ai trong team. Là list: list của một file thay hẳn list trước đó", "Thành phần: next run; model, effort, args: next call"],
    [c("team.max_parallel"), "số nguyên ≥ 1", c("3"), "Số lần gọi thành viên chạy cùng lúc; lượt của PM không tính", "Next run"],
    [c("team.limits.max_review_rounds"), "số nguyên ≥ 1", c("3"), "Số vòng review trong một lần thử của một task trước khi techlead phải quyết định", "Next run"],
    [c("team.limits.max_task_attempts"), "số nguyên ≥ 1", c("3"), "Số lần thử một task (thử lại, giao cho người khác, sửa test của nó) trước khi task được chuyển lên PM. Cũng là số vòng sửa toàn bộ kết quả đã gộp trước khi nó được chuyển lên PM", "Next run"],
    [c("team.worktree.setup"), "list chuỗi", c("[]"), "Các lệnh chạy một lần trong mỗi worktree mới, ví dụ " + c("npm ci"), "Next run"],
    [c("team.worktree.link"), "list đường dẫn tương đối", c("[]"), "Các thư mục mà workspace bỏ qua, được chia sẻ với mọi worktree bằng symlink, ví dụ " + c("node_modules") + ". Nằm trong workspace, không có " + c(".."), "Next run"],
  ],
})}
${table({
  caption: "Các trường của một thành viên (team.members)",
  head: ["Trường", "Kiểu", "Tác dụng"],
  rows: [
    [c("role") + ", " + c("level") + ", " + c("cli"), "bắt buộc", "Một vai trò trong " + c("team.roles") + ", một cấp trong " + c("team.levels") + ", và " + c("claude") + " hoặc " + c("codex")],
    [c("count"), "số nguyên ≥ 1, mặc định " + c("1"), "Mục này tạo ra bao nhiêu thành viên"],
    [c("name"), "tên", "Tên riêng của thành viên, cho mục chỉ có một thành viên"],
    [c("group"), "tên", "Nhóm (một mảng công việc) mà thành viên thuộc về. Mỗi nhóm có một techlead, tối đa một PM riêng, và ít nhất một worker và một checker; PM duy nhất không thuộc nhóm nào dẫn dắt và là người duy nhất nói chuyện với bạn"],
    [c("model") + ", " + c("effort"), "giá trị hoặc " + c("null"), "Thay cho giá trị của cấp, trên CLI của thành viên"],
    [c("args"), "list chuỗi", "Đặt sau các args mà mọi lần gọi CLI đó đều nhận"],
  ],
})}
${ul([
  "Team không có nhóm cần đúng một thành viên kind pm, một kind lead, và ít nhất một worker và một checker. Khi có nhóm, mọi thành viên trừ PM chính đều thuộc một nhóm.",
  "PM hay techlead được đặt tên theo vai trò (và nhóm: " + c("techlead-api") + "); những người khác được đánh số theo vai trò và nhóm (" + c("dev-1") + ", " + c("dev-api-1") + "). Tên, id, cấp, vai trò hay nhóm gồm chữ thường, chữ số, " + c("-") + " hoặc " + c("_") + " (tối đa 40), bắt đầu bằng chữ hoặc số.",
  "Team mặc định: " + c("pm") + " (senior, Codex), " + c("techlead") + " (senior, Codex), " + c("dev-1") + " (senior, Claude), " + c("dev-2") + " (mid, Claude), " + c("qa-1") + " (mid, Claude).",
  "Trong ứng dụng desktop, Settings → Team sửa " + c("team.members") + ", " + c("team.roles") + ", " + c("team.levels") + " và " + c("team.max_parallel") + " (vai trò bị xóa ở đó được ghi thành " + c("null") + "); các key team khác sửa trong file.",
])}
${code(`team:
  id: web
  roles:
    designer: { kind: worker, description: "Writes the pages' markup and styles" }
    qa: null                 # drops AgentDuo's qa role
    tester: { kind: checker }
  members:
    - { role: pm, level: senior, cli: codex }
    - { role: techlead, level: senior, cli: codex }
    - { role: dev, level: mid, cli: claude, count: 2 }
    - { role: designer, level: mid, cli: claude }
    - { role: tester, level: mid, cli: codex, effort: high }
  max_parallel: 3
  worktree:
    link: [node_modules]`, { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "research",
      title: "research",
      html: `${p("Research mode (" + c("/research") + ", " + c("duo research") + "): ai đảm nhận mỗi vai trò, một lượt chạy đi xa đến đâu, và AgentDuo kiểm tra các nguồn mà agent trích dẫn ở đâu. Cách hoạt động: " + link("docs/research", "Chế độ research") + ". Mọi key ở đây áp dụng cho các lượt chạy research bắt đầu sau thay đổi; lượt chạy đang diễn ra hay được resume giữ giá trị của riêng nó, trừ model, effort và args của mỗi thành viên, những thứ theo cấu hình từ lần gọi kế tiếp của thành viên đó (" + link("docs/configuration#crew", "lượt chạy team và research") + ").")}
${table({
  caption: "Các key của research",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("research.members"), "list thành viên", "mười thành viên (bên dưới)", "Ai đảm nhận mỗi vai trò. Là list: list của một file thay hẳn list trước đó. Ứng dụng desktop sửa nó nguyên cả list trong Settings → Configuration → Research"],
    [c("research.max_parallel"), "số nguyên ≥ 1", c("3"), "Số lần gọi thành viên chạy cùng lúc; lượt của advisor không tính"],
    [c("research.sources.resolvers"), "list gồm " + c("arxiv") + ", " + c("crossref") + ", " + c("openalex"), c("[arxiv, crossref]"), "Nơi AgentDuo tra từng nguồn được trích dẫn; nó chỉ gửi một mã định danh hoặc một tiêu đề. " + c("[]") + ": không tra ở đâu, và mọi nguồn đều chưa được kiểm tra. OpenAlex chỉ được hỏi khi có key"],
    [c("research.sources.openalex_key_env"), "tên một biến môi trường, hoặc " + c("null"), c("null"), "Biến chứa key OpenAlex của bạn (bản thân key không bao giờ được ghi vào config); " + c("null") + ": không hỏi OpenAlex"],
  ],
})}
${p("Một thành viên có " + c("role") + " (" + c("advisor") + ", " + c("pi") + ", " + c("scout") + ", " + c("critic") + ", " + c("engineer") + " hoặc " + c("reviewer") + "), " + c("level") + " (một cấp trong " + c("team.levels") + ") và " + c("cli") + ", và có thể có " + c("count") + ", " + c("name") + ", " + c("model") + ", " + c("effort") + " và " + c("args") + ", như một thành viên team. List cần đúng một advisor và một PI, và ít nhất một scout và một critic. Không có engineer thì các scout viết code thí nghiệm; phần review mô phỏng của bài báo cần một reviewer (" + link("docs/research-paper", "Bài báo") + "). Mặc định: advisor (senior, Codex), pi (senior, Claude), hai scout (mid, mỗi CLI một), và hai critic, hai engineer, hai reviewer (senior, mỗi CLI một).")}
${h3("research-limits", "research.limits")}
${table({
  caption: "Các key của research.limits",
  head: ["Key", "Kiểu", "Mặc định", "Tác dụng"],
  rows: [
    [c("max_topics"), "số nguyên ≥ 1", c("5"), "Số chủ đề mà PI được chia phần khảo sát"],
    [c("max_ideas"), "số nguyên ≥ 1", c("12"), "Số ý tưởng yêu cầu trong một vòng, chia cho các scout"],
    [c("shortlist"), "từ 1 đến 5", c("5"), "Số ý tưởng đã xếp hạng để bạn chọn"],
    [c("max_idea_rounds"), "số nguyên ≥ 1", c("2"), "Số vòng ý tưởng, tính cả vòng đầu"],
    [c("max_plan_rounds"), "số nguyên ≥ 1 hoặc " + c("until_agreed"), c("3"), "Số phiên bản của một plan, tính cả bản đầu. Plan vẫn bị chặn ở bản cuối thì bị tranh chấp, và bạn được hỏi"],
    [c("max_duels"), "số nguyên ≥ 0", c("2"), "Số cặp sát ngưỡng của shortlist mà các critic chấm lại một lần"],
    [c("max_contract_rounds"), "số nguyên ≥ 1 hoặc " + c("until_agreed"), c("2"), "Số phiên bản của contract của một thí nghiệm (" + link("docs/research-experiments", "thí nghiệm") + ")"],
    [c("max_fix_rounds"), "số nguyên ≥ 0 hoặc " + c("until_agreed"), c("2"), "Số lần engineer sửa một thí nghiệm mà review các lượt chạy của nó gửi trả; đến lần cuối, bạn được hỏi có tiếp tục sửa không"],
    [c("dev_patience"), "số nguyên ≥ 1", c("3"), "Số vòng phát triển liên tiếp không có phiên bản tốt hơn trước khi bạn được hỏi bước tiếp theo"],
    [c("max_parallel_runs"), "số nguyên ≥ 1", c("1"), "Số lượt chạy đã duyệt chạy cùng lúc trên máy này"],
    [c("max_compute_hours"), "số nguyên ≥ 1 hoặc " + c("null"), c("null"), "Tổng số giờ chạy trên máy này, khi thiết lập chạy mà bạn duyệt không nêu. Chạm mức này thì lượt chạy dừng; " + c("/resume") + " đi tiếp với thêm chừng ấy giờ"],
    [c("max_paper_rounds"), "số nguyên ≥ 1 hoặc " + c("until_agreed"), c("3"), "Số phiên bản của bài báo, tính cả bản đầu (" + link("docs/research-paper", "bài báo") + ")"],
  ],
})}
${p(c("until_agreed") + ": các phiên bản tiếp tục cho đến khi critic cho qua một bản, và dừng khi hai bản liên tiếp không giảm được số vấn đề còn chặn. " + link("docs/config-reference#run-budget", "Ngân sách") + " của lượt chạy vẫn áp dụng, và autopilot không bao giờ nâng một giới hạn (" + link("docs/research-autopilot", "Autopilot của research") + ").")}
${code(`research:
  members:
    - { role: advisor, level: senior, cli: codex }
    - { role: pi, level: senior, cli: claude }
    - { role: scout, level: mid, cli: claude, count: 2 }
    - { role: critic, level: senior, cli: codex }
    - { role: engineer, level: senior, cli: claude }
  max_parallel: 2
  limits:
    max_plan_rounds: until_agreed
    max_compute_hours: 12
  sources:
    resolvers: [arxiv, crossref, openalex]
    openalex_key_env: OPENALEX_API_KEY`, { lang: "yaml", label: ".agentduo/config.yaml" })}`,
    },
  ],
  related: ["docs/configuration", "docs/pipeline", "docs/team", "docs/research", "docs/cli"],
});
