export default ({ c, link, code, ex, p, ul, table, steps, note, h3 }) => ({
  title: "Pipeline",
  description: "Mọi bước của một lượt chạy pipeline AgentDuo: builder và verifier, các chế độ, lập kế hoạch và kiểm tra kế hoạch, triển khai và vòng sửa, cổng lệnh, review code, DONE và cảnh báo.",
  lead: p("Một lượt chạy pipeline đưa một tác vụ qua các bước plan → kiểm tra plan → implement → verify → review. Builder lập kế hoạch và triển khai; verifier kiểm tra kế hoạch khi chế độ yêu cầu và review code, cho đến khi lượt chạy xong hoặc hỏi bạn."),
  sections: [
    {
      id: "start",
      title: "Bắt đầu một lượt chạy",
      html: `${table({
  caption: "Các cách bắt đầu một lượt chạy pipeline",
  head: ["Ở đâu", "Cách làm"],
  rows: [
    ["Chat (mọi giao diện)", c("/pipeline <task>") + " hoặc " + c("/pipeline --mode deep <task>") + ", hoặc <em>Pipeline</em> trong menu người nhận của ứng dụng desktop và VS Code"],
    ["Terminal, chạy một lượt rồi thoát", c('duo "<task>"') + ", " + c('duo run "<task>"') + ", " + c("duo --task-file task.md") + "; " + c("--mode auto|fast|balanced|deep") + " chọn chế độ"],
  ],
})}
${ul([
  `Phải cài lệnh ${c("git")} và phải tìm thấy CLI của cả hai bên; cấu hình được kiểm tra trước khi bất cứ thứ gì bắt đầu. Workspace không cần repository Git: trong một thư mục không có repository, lượt chạy giữ snapshot trong repository riêng của AgentDuo (${link("docs/workspace#no-repository", "thư mục không có repository Git")}).`,
  `Mỗi workspace chỉ làm một việc tại một thời điểm, trên mọi cửa sổ: khóa trong thư mục runs được giữ trong lúc lượt chạy diễn ra và trong lúc nó chờ bạn (${link("docs/workspace#windows", "nhiều cửa sổ")}).`,
  `Lượt chạy nhận một id như ${c("20261031-101500-add-refresh-tokens")} và một thư mục riêng: ${link("docs/data-diagnostics#run-files", "các tệp của lượt chạy")}.`,
])}`,
    },
    {
      id: "roles",
      title: "Builder và verifier",
      html: `${p("Hai agent chia việc theo chức năng. <strong>Builder</strong> lập kế hoạch cho tác vụ rồi triển khai nó, trong cùng một session: phần triển khai bắt đầu từ kế hoạch mà chính nó đã viết và chỉ được báo những gì mới. <strong>Verifier</strong> kiểm tra kế hoạch và review code, trong session riêng của nó; nó không bao giờ review việc của chính mình.")}
${table({
  caption: "Các bước và ai làm",
  head: ["Bước", "Do ai làm", "Agent mặc định", "Khi nào chạy"],
  rows: [
    [c("PLAN"), "builder (bước " + c("planner") + ")", "Claude Code", "luôn luôn"],
    [c("PLAN_PROPOSAL"), "verifier, với một kế hoạch của riêng nó (chạy như bước " + c("plan_reviewer") + ")", "Codex", "ở chế độ deep"],
    [c("PLAN_REVIEW"), "verifier: kiểm tra kế hoạch (" + c("plan_reviewer") + ")", "Codex", "theo chế độ"],
    [c("IMPLEMENT"), "builder (" + c("implementer") + ")", "Claude Code", "luôn luôn"],
    [c("VERIFY"), "các cổng của bạn", "AgentDuo chạy các lệnh", "sau mỗi vòng triển khai"],
    [c("CODE_REVIEW"), "verifier (" + c("code_reviewer") + ")", "Codex", "theo chế độ"],
  ],
})}
${p("Chọn CLI cho mỗi bên bằng " + c("agents.builder") + " và " + c("agents.verifier") + ". Mỗi bước vẫn giữ flag, model và effort riêng trên từng CLI (" + c("role_args") + ", " + c("role_models") + ", " + c("role_efforts") + ", theo tên bước):")}
${ex("config/codex-builder.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "modes",
      title: "Chế độ: một lượt chạy đi sâu đến đâu",
      html: `${p(c("pipeline.mode") + " (hoặc " + c("--mode") + ") quyết định một lượt chạy dành bao nhiêu công sức cho kế hoạch và review: " + c("auto") + " (mặc định), " + c("fast") + ", " + c("balanced") + " hoặc " + c("deep") + ".")}
${table({
  caption: "Mỗi chế độ làm gì",
  head: ["", c("fast"), c("balanced"), c("deep")],
  rows: [
    ["Verifier viết kế hoạch riêng, builder gộp vào", "không", "không", "có, trước mọi lượt kiểm tra"],
    ["Kiểm tra kế hoạch", "không bao giờ", "khi kế hoạch nêu một vùng rủi ro", "luôn luôn"],
    ["Review code", "chỉ khi cần", "khi các cổng đã đạt", "luôn luôn, cả khi cổng thất bại"],
    ["Dừng để bạn duyệt kế hoạch (" + c("plan_approval: deep") + ")", "không", "không", "có, trước mọi dòng code"],
    ["Effort, ở bước bạn không đặt", "lập kế hoạch low, còn lại medium", "kiểm tra kế hoạch high, còn lại medium", "high"],
    ["Số phiên bản kế hoạch / vòng sửa (mặc định)", "1 / 1", "2 / 2", "3 / 3"],
  ],
})}
${ul([
  `“Chỉ khi cần” nghĩa là: kế hoạch nêu một vùng rủi ro, không có cổng bắt buộc nào kiểm chứng được code, hoặc code đã qua hơn một vòng triển khai (một vòng sửa cổng thất bại, một vòng sửa sau review, hoặc một kế hoạch mới sau khi đã bắt đầu triển khai). Kế hoạch nêu ${c("security")} hoặc ${c("data")} luôn được review, ở mọi chế độ.`,
  "Chế độ không bao giờ thay đổi điều gì quyết định DONE. Chế độ nào cũng giữ phạm vi và các tiêu chí chấp nhận, mốc gốc và bước kiểm tra mâu thuẫn, các cổng bắt buộc và bước kiểm tra cuối, các cơ chế dừng một vòng lặp không tiến triển, ngân sách của lượt chạy, và các quyết định của bạn.",
])}
${h3("auto", "auto: chọn từ kế hoạch đầu tiên")}
${p("Kế hoạch của builder tự nêu các vùng rủi ro mà nó đụng tới. Với " + c("auto") + ", AgentDuo đọc kế hoạch đầu tiên:")}
${ul([
  `<strong>deep</strong>: có vùng rủi ro ${c("security")}, ${c("data")}, ${c("migration")}, ${c("irreversible")}, ${c("public_api")} hoặc ${c("architecture")}, hoặc hơn 15 bước, hoặc hơn 30 tệp;`,
  `<strong>fast</strong>: tối đa 6 bước và 8 tệp, không có vùng rủi ro nào, và có một cổng bắt buộc kiểm chứng được code (khi ${c("quality_gates.require_tests_pass")} bật);`,
  "<strong>balanced</strong>: mọi trường hợp còn lại.",
])}
${p("Cho đến khi có kế hoạch đó, một lượt chạy auto lập kế hoạch với effort của balanced.")}
${h3("mode-rises", "Chế độ chỉ đi lên")}
${ul([
  `${c("plan")}: ở lượt chạy auto, một phiên bản kế hoạch sau đòi hỏi nhiều hơn;`,
  `${c("unplanned_files")}: ở lượt chạy fast, phần triển khai đã sửa từ 3 tệp trở lên mà không bước nào của kế hoạch nêu tên;`,
  `${c("critical_finding")}: một lượt review báo một phát hiện critical.`,
])}
${p("Lên chế độ giữ nguyên mọi việc lượt chạy đã làm và nâng giới hạn của nó lên mức của chế độ mới, lấy mức rộng hơn. Không gì hạ chế độ xuống, và chế độ do bạn chọn vẫn đi lên khi có " + c("unplanned_files") + " và " + c("critical_finding") + ". Mỗi lần lên chế độ được ghi trong dòng thời gian, báo cáo và " + c("duo status") + ".")}
${ex("config/modes.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "planning",
      title: "Lập kế hoạch và kiểm tra kế hoạch",
      html: `${steps([
  ["PLAN", p("Builder viết kế hoạch gồm mục tiêu, phạm vi, các bước cùng các tệp của chúng, tiêu chí chấp nhận, rủi ro và vùng rủi ro (" + c("plan.v1.md") + "). Với " + c("auto") + ", chế độ được chọn từ kế hoạch này.")],
  ["PLAN_PROPOSAL", p("Ở chế độ deep, verifier viết một kế hoạch của riêng nó mà không xem kế hoạch của builder (" + c("proposal.md") + "). Builder gộp hai kế hoạch vào phiên bản tiếp theo của mình.")],
  ["PLAN_REVIEW", p("Khi chế độ yêu cầu, verifier đối chiếu kế hoạch với repository và liệt kê các vấn đề theo mức độ nghiêm trọng. Nó chỉ chấp thuận khi không còn vấn đề nào chặn; một chấp thuận mà vẫn liệt kê vấn đề chặn được tính là yêu cầu thay đổi, kèm cảnh báo. Yêu cầu thay đổi quay về builder để viết phiên bản mới.")],
])}
${p("Chấp thuận của verifier làm kế hoạch thành bản cuối (" + c("plan.final.md") + "). Ở fast, hoặc ở balanced khi kế hoạch không nêu vùng rủi ro nào, kế hoạch của builder là bản cuối ngay khi viết xong. Không còn bước chốt kế hoạch riêng. Kế hoạch không ai kiểm tra vẫn đi qua bước kiểm tra mâu thuẫn: một mâu thuẫn với cổng bắt buộc dừng lượt chạy với " + c("requirements_conflict") + " trước khi có dòng code nào.")}
${p("Chế độ giới hạn số phiên bản kế hoạch (" + c("pipeline.modes.<mode>.plan_versions") + "). Đến giới hạn đó mà chưa có kế hoạch được chấp thuận, lượt chạy dừng với " + c("max_planning_rounds") + " và hỏi bạn: resume sẽ triển khai kế hoạch mới nhất, được ghi nhận là do bạn chấp nhận. Với " + c("pipeline.plan_approval") + " (mặc định " + c("deep") + ": chỉ các lượt chạy deep; hoặc " + c("always") + ", " + c("never") + "), lượt chạy cũng dừng với " + c("plan_ready") + " khi kế hoạch đã là bản cuối, để bạn duyệt trước khi có dòng code nào.")}`,
    },
    {
      id: "implementation",
      title: "Triển khai và vòng sửa",
      html: `${ul([
  "Trước vòng đầu tiên, AgentDuo chụp snapshot workspace làm mốc gốc; sau mỗi vòng nó chụp lại.",
  `Builder triển khai kế hoạch cuối trong chính session đã lập kế hoạch (vòng 1), hoặc trả lời mọi phát hiện chặn trong một lượt (một vòng sửa), và báo ${c("completed")} hoặc ${c("blocked")} kèm lý do. ${c("blocked")} dừng lượt chạy với ${c("implementer_blocked")}.`,
  "Builder không trả lời mọi phát hiện còn mở sẽ bị cảnh báo trong báo cáo.",
  `Mỗi lượt review còn chặn mở một vòng sửa, tối đa ${c("fix_rounds")} của chế độ (${c("pipeline.modes.<mode>.fix_rounds")}). Sau đó lượt chạy dừng với ${c("fix_rounds")}: chưa xong, và không gì được bỏ qua. Resume cho thêm chừng ấy vòng sửa nữa; revise lập kế hoạch lại.`,
])}
${h3("switch", "Khi vòng sửa giậm chân tại chỗ")}
${p("Lần đầu một lượt review chặn đúng những phát hiện như lượt review trước nó, trong khi vẫn còn vòng sửa, builder và verifier đổi vai cho phần còn lại của lượt chạy. Builder mới tiếp tục trong session mà nó đã review, nên nó biết các phát hiện và code; verifier mới bắt đầu một session mới, nên nó không review việc của chính mình. Effort của mỗi bước, ở bước bạn không đặt, tăng một mức (không quá high). Việc đổi vai chỉ xảy ra một lần mỗi lượt chạy: nếu sau đó vẫn giậm chân tại chỗ, lượt chạy dừng với " + c("review_stalled") + ". Từ lúc đó CLI của verifier triển khai, nên nó cũng cần quyền ghi (" + link("docs/permissions#unattended", "lượt chạy không người theo dõi") + ").")}`,
    },
    {
      id: "gates",
      title: "Cổng lệnh (VERIFY)",
      html: `${p("Cổng là các lệnh của bạn mà AgentDuo tự chạy sau mỗi vòng triển khai, trong workspace, qua shell. Chúng là tùy chọn; nếu không có, lượt chạy đi thẳng từ IMPLEMENT sang CODE_REVIEW.")}
${ex("config/gates.yaml", { label: ".agentduo/config.yaml" })}
${ul([
  `Một cổng đạt khi lệnh của nó thoát với mã 0. ${c("required")} là true trừ khi bạn đặt thành false; cổng tùy chọn chỉ được báo cáo.`,
  `Mỗi cổng có ${c("timeout_sec")}, hoặc ${c("limits.gate_timeout_sec")} (900 giây). Đầu ra được ghi trong thư mục ${c("gates/")} của lượt chạy, và ${c("limits.max_gate_output_chars")} ký tự cuối (6.000) được gửi cho các agent.`,
  `Khi một cổng bắt buộc thất bại, công việc quay lại builder cho một vòng nữa, không qua review (trừ khi chế độ là deep hoặc ${c("quality_gates.review_on_gate_failure")} là true). Các vòng này không phải vòng sửa: sau ${c("limits.max_consecutive_gate_failures")} vòng thất bại liên tiếp (3), lượt chạy dừng với ${c("gates_failing")}.`,
  "Nếu một cổng làm thay đổi tệp trong cây làm việc, AgentDuo cảnh báo và chụp snapshot lại, để verifier thấy cây đúng như các cổng để lại.",
  `${c("duo init")} gợi ý các cổng mà nó phát hiện được (script trong package.json, pytest, go test, cargo test, target test trong Makefile), ở dạng đã chú thích.`,
])}
${note(p("Cổng không giống với " + c("quality_gates") + ": " + c("gates") + " là các lệnh được chạy; " + c("quality_gates") + " là chính sách review bên dưới, không chạy gì cả."))}`,
    },
    {
      id: "review",
      title: "Review code",
      html: `${p("Khi chế độ yêu cầu review, verifier nhận kế hoạch cuối, diff từ mốc gốc đến snapshot mới nhất (tối đa " + c("limits.max_diff_chars") + ", 120.000 ký tự; diff dài hơn bị cắt và verifier được báo điều đó), diff stat, kết quả các cổng, các phát hiện còn mở và báo cáo của builder. Verifier phải nêu rõ snapshot đã review.")}
${p("Verifier trả lời bằng các phát hiện, mỗi phát hiện có một mức độ (" + c("critical") + ", " + c("high") + ", " + c("medium") + ", " + c("low") + "), và chấp thuận hoặc không. Một lượt chạy là " + c("DONE") + " khi tất cả điều sau đều đúng:")}
${ul([
  `verifier chấp thuận (hoặc ${c("quality_gates.require_codex_approval")} là false); lượt chạy fast không cần review thì được các cổng đã đạt chấp thuận;`,
  `không phát hiện nào có mức độ chặn (${c("quality_gates.blocking_severities")}, mặc định là critical và high);`,
  `mọi cổng bắt buộc đều đạt, nếu bạn có cổng (và ${c("quality_gates.require_tests_pass")} là true).`,
])}
${p("Nếu không, mọi phát hiện chặn được gửi cho builder trong một vòng sửa. Một phát hiện critical nâng chế độ lên, và khi " + c("quality_gates.stop_on_critical_issue") + " là true, nó dừng lượt chạy với " + c("critical_finding") + " trước. Một chấp thuận mà vẫn liệt kê phát hiện chặn được tính là yêu cầu thay đổi, kèm cảnh báo.")}`,
    },
    {
      id: "review-policy",
      title: "Chính sách review (quality_gates)",
      html: `${table({
  caption: "Các khóa quality_gates",
  head: ["Khóa", "Mặc định", "Tác dụng"],
  rows: [
    [c("require_tests_pass"), c("true"), "Một cổng bắt buộc thất bại sẽ ngăn lượt chạy đạt DONE và trả công việc lại."],
    [c("require_codex_approval"), c("true"), "Verifier phải chấp thuận. Tên này mang tính lịch sử: nó áp dụng cho bất kỳ agent nào làm verifier."],
    [c("stop_on_critical_issue"), c("true"), "Một phát hiện critical dừng lượt chạy và hỏi bạn."],
    [c("blocking_severities"), c("[critical, high]"), "Các phát hiện và vấn đề ở các mức này chặn việc chấp thuận."],
    [c("review_on_gate_failure"), c("false"), "Review một vòng dù có cổng bắt buộc thất bại, ở mọi chế độ (deep luôn làm vậy)."],
  ],
})}
${ex("config/review-policy.yaml", { label: ".agentduo/config.yaml" })}`,
    },
    {
      id: "budget",
      title: "Ngân sách của lượt chạy",
      html: `${p("Giới hạn số vòng chặn từng vòng lặp; ngân sách chặn cả một lượt chạy pipeline, qua mọi bước, mọi vòng và mọi lần thử lại. Mỗi giới hạn đều tắt trừ khi bạn đặt nó.")}
${code(`limits:
  max_run_tokens: 2000000      # token của mọi lời gọi agent
  max_run_cost_usd: 10         # chi phí mà các CLI báo
  max_run_agent_calls: 40      # số lời gọi CLI agent, tính cả lần thử lại
  max_run_minutes: 90          # thời gian làm việc, không tính lúc chờ bạn`, { lang: "yaml", label: ".agentduo/config.yaml" })}
${table({
  caption: "Bốn giới hạn và mức chính xác của từng giới hạn",
  head: ["Khóa", "Đếm gì", "Giữ chính xác đến đâu"],
  rows: [
    [c("max_run_agent_calls"), "mọi tiến trình CLI agent được khởi động: tính cả lần thử lại và lượt chạy dự phòng", "Chính xác: không lời gọi nào bắt đầu khi đã vượt."],
    [c("max_run_minutes"), "thời gian làm việc của các bước (lời gọi agent và cổng), không tính lúc một quyết định, câu hỏi hay lời hỏi quyền chờ bạn", "Không bước hay lời gọi nào bắt đầu khi đã vượt; lời gọi đang chạy thì chạy xong (chậm nhất " + c("limits.agent_timeout_sec") + " sau đó)."],
    [c("max_run_tokens"), "token mà mọi lời gọi báo, tính cả lần thử thất bại và bị dừng", "Chỉ biết số token khi lời gọi kết thúc, nên lời gọi vượt giới hạn vẫn chạy xong."],
    [c("max_run_cost_usd"), "chi phí mà các CLI báo", "Mỗi lời gọi Claude được chính Claude giới hạn ở phần ngân sách còn lại, nên nó dừng sát giới hạn. Codex không báo chi phí: xem bên dưới."],
  ],
})}
${ul([
  "Ngân sách được kiểm tra trước mỗi bước và trước mỗi lần thử của một lời gọi agent. Một lời gọi thất bại khi ngân sách đã chạm giới hạn sẽ dừng lượt chạy vì ngân sách, không phải vì lỗi agent.",
  `Màn hình hiện ngân sách ở mỗi bước (${c("budget 1.2M/2M tok · 31/40 calls")}), ${c("duo status")} và báo cáo cũng vậy. Một cảnh báo xuất hiện khi một giới hạn đã dùng 80%.`,
  `Trong ứng dụng desktop, Settings → Configuration → Rounds & limits có chúng trong thẻ <em>Budget per pipeline run</em>; để trống là không giới hạn. Chúng áp dụng cho các lượt chạy bắt đầu sau khi đổi. Một lượt chạy giữ ngân sách lúc nó bắt đầu; lượt chạy bắt đầu mà không có ngân sách sẽ lấy ngân sách từ cấu hình mà nó chạy tiếp theo (${c("duo resume --reload-config")}).`,
  `Chat và ${c("/discuss")} không có ngân sách: chúng chỉ là từng câu hỏi một.`,
])}
${h3("cost", "Chi phí: Codex không báo")}
${p("Chi phí là những gì các CLI báo. Claude Code báo chi phí cho mỗi lời gọi; Codex không báo, và chi phí của nó không bao giờ được tính là bằng không. Lượt chạy đếm các lời gọi đó là chưa có giá, và hiện chi phí như một cận dưới: " + c("$1.20+/$10.00 (3 calls unpriced)") + ". Hãy giới hạn Codex bằng token hoặc số lời gọi. Mỗi lời gọi Claude nhận " + c("--max-budget-usd") + " bằng phần còn lại của lượt chạy, hoặc " + c("claude.max_budget_usd") + " khi giá trị đó thấp hơn.")}
${h3("budget-reached", "Khi chạm một giới hạn")}
${p("Lượt chạy không bắt đầu thêm bước hay lời gọi agent nào và chờ bạn với lý do " + c("budget_exhausted") + ", nêu từng giới hạn đã chạm và mức chính xác của nó. Mọi thứ được giữ lại: kế hoạch, review, tệp của bạn, báo cáo. Ở chế độ plain, lượt chạy thoát với mã 2.")}
${ul([
  `<strong>Resume</strong> cho mỗi giới hạn đã chạm thêm một phần nữa (lượng đã dùng, cộng thêm đúng bằng mức cấu hình đặt) và chạy bước mà nó đã dừng trước đó.`,
  `<strong>Revise</strong> nâng chúng theo cùng cách, rồi lập kế hoạch lại với ghi chú của bạn.`,
  `<strong>Abort</strong> kết thúc lượt chạy và không nâng gì.`,
])}
${p("Chỉ " + c("resume") + " và " + c("revise") + " nâng các giới hạn đã chạm; không gì khác làm được. Khi cấu hình đang dùng không còn đặt một giới hạn, việc tiếp tục sẽ bỏ giới hạn đó. " + link("docs/decisions-resume", "Quyết định") + ".")}`,
    },
    {
      id: "warnings",
      title: "Cảnh báo",
      html: `${p("AgentDuo không chặn gì, nhưng nó báo cáo. Cảnh báo hiện trên màn hình ngay khi xảy ra và trong " + c("report.md") + " của lượt chạy:")}
${ul([
  "tệp bị thay đổi trong lúc một agent lập kế hoạch, kiểm tra kế hoạch hoặc review;",
  "tệp bị thay đổi bên ngoài workspace trong một bước, với đường dẫn tương đối so với workspace (" + c("../shared/x.ts") + ");",
  "các lời gọi công cụ mà Claude bị từ chối, kèm tên công cụ;",
  "các cổng đã làm thay đổi cây làm việc;",
  "một chấp thuận còn vấn đề chặn, một builder bỏ qua phát hiện, một bước chạy lại sau khi bị gián đoạn.",
])}`,
    },
    {
      id: "when-done",
      title: "Khi lượt chạy kết thúc",
      html: `${p("Không có gì được commit hay push. Các thay đổi nằm trong cây làm việc của bạn:")}
${code("git status\ngit diff", { lang: "sh", label: "Terminal" })}
${p(c("report.md") + " của lượt chạy có dòng thời gian, kết quả các cổng, diff stat, các vấn đề chưa giải quyết, cảnh báo, chi phí và token, cùng phần <em>Mode and metrics</em>: chế độ và lý do, mỗi lần lên chế độ, việc đổi vai, các lời gọi tiếp tục sau khi quá thời gian, kết luận của lượt review đầu tiên và các vòng sửa. " + c("/diff") + ", " + c("/plan") + " và " + c("/status") + " hiển thị chúng trong chat; bảng inspector của ứng dụng desktop và menu ⋯ của VS Code cũng mở được chúng.")}
${p(c("duo stats") + " tổng hợp các lượt chạy của workspace theo chế độ mà chúng kết thúc: số lời gọi agent và token mỗi lượt, số phút làm việc, tỉ lệ lượt có review đầu tiên chấp thuận, các lượt cần vòng sửa, số quyết định mỗi lượt, tỉ lệ đã kiểm chứng và chi phí của mọi lượt chạy chia cho số lượt kết thúc ở DONE (Codex không báo chi phí). " + c("--json") + " in ra các con số. " + link("docs/cli#inspect", "duo stats") + ".")}`,
    },
  ],
  related: ["docs/decisions-resume", "docs/config-reference#pipeline", "docs/permissions", "learn/first-task"],
});
