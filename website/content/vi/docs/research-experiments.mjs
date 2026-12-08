export default ({ c, link, code, p, ul, table, steps, note, h3 }) => ({
  title: "Thí nghiệm",
  description: "Giai đoạn 2 của research: hợp đồng và giao thức đóng băng, phát triển trên tập dev, xác nhận một lần trên tập test, các batch do bạn duyệt, và kết luận do agentduo tính từ các metric.",
  lead: p("Giai đoạn 2 biến mỗi kế hoạch đã đóng băng mà bạn chọn thành một thí nghiệm. Giao thức của thí nghiệm được cố định trước khi có dòng code nào của phương pháp. Phương pháp chỉ được phát triển trên tập dev, phiên bản được chọn chạy một lần trên tập test, và agentduo tính kết luận từ các metric theo quy tắc đã đóng băng. Mọi lượt chạy đều cần bạn duyệt: từng batch một, hoặc một lần qua thiết lập chạy."),
  sections: [
    {
      id: "gate",
      title: "Cổng vào giai đoạn 2",
      html: `${p("Sau khi bạn ký dossier và " + c("REPORT.md") + " đã được viết, lượt chạy research nào có ít nhất một kế hoạch đã đóng băng sẽ hỏi <em>Next phase</em>. Bạn chọn những kế hoạch đã đóng băng cần kiểm chứng (câu hỏi liệt kê tối đa bốn kế hoạch), hoặc chọn <em>Stop here</em>: lượt chạy kết thúc với dossier giữ nguyên như hiện tại. Cũng câu hỏi này có lựa chọn autopilot, để autopilot trả lời thay bạn ở các điểm dừng về sau; nếu chỉ chọn mục này, autopilot sẽ đi tiếp với mọi kế hoạch đã đóng băng (" + link("docs/research-autopilot", "Autopilot của research") + ").")}
${ul([
  "Chỉ chọn được kế hoạch đã đóng băng. Kế hoạch ấy đã ghi sẵn, từ trước khi có bất kỳ kết quả nào, kết quả nào sẽ ủng hộ ý tưởng và kết quả nào sẽ bác bỏ ý tưởng. Giai đoạn 2 buộc thí nghiệm theo đúng điều đó.",
  `Bạn có thể hoãn câu hỏi này: ${c("/resume")} sẽ hỏi lại. Với lượt chạy đã dừng ở đây, ${c("/research continue")} cũng hỏi lại (kể cả lượt chạy đã xong giai đoạn 1 từ trước khi có giai đoạn 2 và 3). Các kế hoạch còn tranh chấp được hỏi trước (${link("docs/research", "Chế độ research")}).`,
])}`,
    },
    {
      id: "run-setup",
      title: "Thiết lập chạy",
      html: `${p("Ngay sau cổng, advisor hỏi các lượt chạy sẽ diễn ra ở đâu và theo cách nào, rồi viết một thiết lập chạy. Bạn duyệt thiết lập đó (<em>Approve</em>) hoặc gửi lại kèm ý kiến của mình (<em>Ask for changes</em>). Advisor hỏi nơi chạy trước (máy này, Colab, hoặc server hay cluster của bạn; khi chọn, bạn có thể ghi luôn phần cứng ở đó), sau đó chỉ hỏi những gì câu trả lời của bạn còn bỏ ngỏ.")}
${table({
  caption: "Thiết lập chạy gồm những gì",
  head: ["Phần", "Nội dung"],
  rows: [
    ["Máy này", "Phần cứng của máy (agentduo tự đọc hệ điều hành, CPU và bộ nhớ, nhưng không bao giờ đọc GPU; để trống khi không có thí nghiệm nào chạy ở đây), môi trường để chạy (một môi trường conda có sẵn, hoặc môi trường do engineer tạo), và ghi chú."],
    ["Nơi khác", c("none") + ", " + c("colab") + ", " + c("server") + " hoặc " + c("cluster") + ", cách chạy ở đó, và phần cứng ở đó."],
    ["Cho từng ý tưởng", "Phần phát triển chạy ở đâu, phần xác nhận chạy ở đâu, và code ở dạng nào: " + c("scripts") + ", " + c("notebook") + " hoặc " + c("slurm") + ". Thiết lập chạy và câu hỏi về nó vẫn gọi hai nơi này là “pilot” và “full”: nơi pilot là nơi chạy batch tài nguyên và các batch phát triển; nơi full là nơi chạy phần xác nhận, các lượt chạy mở rộng và mọi lần đo bổ sung."],
    ["Bàn giao", "Với các batch chạy ở nơi khác: " + c("each") + ", bàn giao riêng từng batch ngay khi batch đó sẵn sàng, hoặc " + c("together") + " (" + link("docs/research-experiments#handover", "bên dưới") + ")."],
    ["Dữ liệu", "Dữ liệu lấy từ đâu và được đặt ở đâu."],
    ["Giới hạn thời gian", c("max_run_minutes") + ": thời gian tối đa của một lượt chạy trên máy này (null: không giới hạn). " + c("max_compute_hours") + ": tổng số giờ chạy trên máy này, chỉ được đặt khi bạn yêu cầu giới hạn (null: lấy theo " + c("research.limits.max_compute_hours") + ", mặc định không giới hạn)."],
  ],
})}
${ul([
  "Duyệt thiết lập chạy cũng là duyệt phần phát triển của các ý tưởng mà thiết lập bao gồm: bước kiểm tra evaluator, batch tài nguyên và mọi batch phát triển sẽ bắt đầu mà không hỏi bạn. Chúng vẫn hiện trong chat, mỗi batch là một tài liệu liệt kê mọi lệnh. Nếu thiết lập đặt phần phát triển ở nơi khác, bạn vẫn tự chạy các batch đó ở đó và mang đầu ra về. Phần xác nhận, các lượt chạy mở rộng và mọi lần đo bổ sung thì được hỏi từng batch một.",
  "Bước kiểm tra evaluator và việc chấm điểm luôn chạy trên máy này, kể cả khi không có thí nghiệm nào chạy ở đây: evaluator đã đóng băng chấm mọi lượt chạy ngay trên máy này.",
  "Những gì bạn nói với advisor có thể dẫn tới một phiên bản thiết lập mới. Bạn duyệt lại phiên bản đó; phiên bản mới áp dụng cho các batch chưa chạy, và khi bạn duyệt, batch đang chờ nào bị chuyển sang nơi khác sẽ được hỏi lại.",
  `Khi số giờ chạy trên máy này chạm giới hạn trong thiết lập, không lượt chạy mới nào được bắt đầu ở đó và lượt chạy research dừng lại; ${c("/resume")} nâng giới hạn thêm một hạn mức nữa.`,
])}`,
    },
    {
      id: "experiments",
      title: "Thí nghiệm và những ai tham gia",
      html: `${p("Mỗi ý tưởng được chọn trở thành một thí nghiệm mang tên ý tưởng đó (" + c("I1") + ", " + c("I3") + "), có thư mục riêng trong dossier. Ba vai trò cùng làm việc trên thí nghiệm, và mỗi lần gọi đều chạy trong thư mục đó:")}
${table({
  caption: "Ai làm gì trong một thí nghiệm",
  head: ["Vai trò", "Viết gì", "Ở đâu"],
  rows: [
    ["PI", "Hợp đồng và evaluator; đề xuất cho mỗi vòng phát triển; bằng chứng cho brief ở cuối giai đoạn", c("eval/")],
    ["Engineer", "Code, batch tài nguyên và từng batch lượt chạy, kèm môi trường mà code cần", c("code/")],
    ["Critic", "Kiểm tra hợp đồng, review tài nguyên và từng vòng phát triển, thẩm định từng batch chạy trên tập test", "đọc mọi thứ; không viết gì"],
  ],
})}
${ul([
  "Mỗi thí nghiệm có một engineer, được giao lần lượt cho các engineer trong team. Nếu team không có engineer, các scout sẽ viết code, và giai đoạn 2 báo cho bạn điều này một lần.",
  "Critic được chọn trên một CLI khác với CLI của tác giả, miễn là team có critic trên CLI kia, để CLI đã làm ra một phần việc không tự chấm phần việc ấy.",
  "agentduo giữ các bản sao riêng (evaluator đã đóng băng, mọi bản lưu của code) trong thư mục riêng của lượt chạy research, nằm dưới thư mục runs, chứ không trong dossier: sửa " + c("eval/") + " hay " + c("code/") + " trong dossier không thể thay đổi những gì đã đóng băng hay đã chạy.",
])}
${code(`research/<slug>/
  EXPERIMENTS.md          mọi batch, lượt chạy, metric, review và kết luận, cùng bằng chứng cho brief
  experiments/
    ASSETS.md             sổ tài nguyên: mọi tài nguyên, phiên bản và SHA-256 các tệp của nó
    RUNBOOK.md            được viết khi các batch được bàn giao để chạy ở nơi khác
    run_all.sh            mọi lệnh của các batch đó, theo thứ tự
    I1/
      eval/               evaluator của PI, kèm một đầu ra mẫu và một đầu ra sai
      code/               code của engineer; các batch phát triển chạy ở đây
      DEVELOPMENT.md      mọi vòng phát triển
      frozen/B9.sha256    các tệp mà batch B9 kiểm tra trước khi chạy
      confirm-B9/         bản sao đã lưu của phiên bản được chọn, khôi phục để xác nhận
      runs/R31/           một lượt chạy: outputs/, metrics.json, score.log, các log`, { label: "Dossier trong thư mục của bạn" })}
${p("Mỗi lượt chạy cũng là một dòng trong chat: id, thí nghiệm, tên và seed, trạng thái và các metric. Khi mở ra, dòng đó cho thấy lệnh, thư mục làm việc của lệnh, thư mục riêng của lượt chạy, batch, nơi chạy, mã thoát, và lý do nếu lượt chạy thất bại.")}`,
    },
    {
      id: "contract",
      title: "Hợp đồng",
      html: `${p("Trước khi có dòng code nào của phương pháp, PI viết hợp đồng của thí nghiệm: ý tưởng sẽ được đánh giá ra sao. Phương pháp không nằm trong hợp đồng, và không điều gì về phương pháp làm thay đổi được hợp đồng.")}
${table({
  caption: "Những gì hợp đồng cố định",
  head: ["Phần", "Cố định điều gì"],
  rows: [
    ["Các phép so sánh của brief", "Từng phép so sánh trong brief đã duyệt (" + c("Q1") + ", " + c("Q2") + "…) mà thí nghiệm này trả lời dứt điểm, gắn với các lượt chạy lõi và metric dùng để trả lời, và trả lời bằng cách nào"],
    ["Metric", "Khóa của từng metric trong " + c("metrics.json") + ", metric đo gì, chiều nào là tốt hơn, và bản cài đặt tham chiếu"],
    ["Lượt chạy", "Từng lượt chạy bắt buộc: " + c("baseline") + ", " + c("idea") + " hoặc " + c("ablation") + "; " + c("core") + " (đủ để kết luận về dự đoán) hoặc " + c("extended") + " (ablation, thêm tập dữ liệu, chạy sau khi đã có kết luận)"],
    ["Tập dữ liệu", "Nguồn, phiên bản và giấy phép của từng tập dữ liệu, những gì giao thức cần ở tập đó, cùng các tệp dev và tệp test"],
    ["Baseline", "Bản cài đặt của từng baseline ở một phiên bản cố định, và con số đã công bố mà baseline phải tái lập được"],
    ["Metric chính", "Metric mà quá trình phát triển bám theo, trên những tập dữ liệu nào, và mức cải thiện nhỏ nhất được tính (" + c("min_gain") + ")"],
    ["Ràng buộc", "Các điều kiện bắt buộc phải thỏa, ví dụ mức giảm chất lượng được phép khi giảm bộ nhớ"],
    ["Seed", "Các seed dev, các seed kiểm tra, số seed test, và kết quả trên các seed được gộp bằng trung bình hay trung vị"],
    ["Tinh chỉnh", "Cùng một cách tìm kiếm và cùng ngân sách cho phương pháp và mọi baseline, trên tập dev"],
    ["Quy tắc", c("supports") + " và " + c("refutes") + ", mỗi quy tắc là một danh sách mệnh đề, ví dụ " + c("idea.peak_mb < baseline.peak_mb - 5")],
    ["Evaluator", "Một lệnh trong " + c("eval/") + " đọc đầu ra của một lượt chạy (" + c("{outputs}") + ") và ghi " + c("metrics.json") + " (" + c("{metrics}") + ") cho một tập (" + c("{split}") + "), kèm một đầu ra mẫu và một đầu ra cố tình sai"],
  ],
})}
${p("Phần lõi (core) là tập lượt chạy nhỏ nhất đủ để kết luận về dự đoán: phương pháp và các baseline mạnh nhất trên các tập dữ liệu chính. Mọi lượt chạy mà quy tắc nhắc tới đều phải thuộc phần lõi. Một phép so sánh thường cần nhiều phép đo: câu hỏi “Có thể giảm bộ nhớ đỉnh mà vẫn giữ chất lượng không?” cần đo cả bộ nhớ đỉnh lẫn chất lượng, so với baseline đã thống nhất, trên cùng dữ liệu. Nếu chỉ có số đo bộ nhớ thấp hơn thì mới trả lời được một nửa, nên quy tắc supports phải chứa mọi điều kiện của nhận định kết hợp này. Nhiều ý tưởng có thể cùng góp phần trả lời một phép so sánh.")}
${h3("contract-check", "Kiểm tra hợp đồng")}
${p("Một critic trên CLI khác đối chiếu hợp đồng với kế hoạch đã đóng băng và giao thức của lĩnh vực: quy tắc phải nói đúng những gì <em>supports</em> và <em>refutes</em> của kế hoạch nói, không được lỏng hơn; evaluator phải tính các metric đúng như định nghĩa; quy tắc không được dùng lượt chạy mở rộng nào. Critic thông qua hợp đồng hoặc yêu cầu sửa, tối đa " + c("research.limits.max_contract_rounds") + " phiên bản (2, hoặc " + c("until_agreed") + ": tiếp tục viết phiên bản mới cho đến khi có một phiên bản được thông qua, và dừng khi hai phiên bản liên tiếp không làm giảm số vấn đề). Bản sửa chỉ thay đổi những gì các vấn đề yêu cầu và nêu tên các phần đã đổi (các tệp trong " + c("eval/") + " được so bằng digest); critic review đúng những thay đổi đó, hiển thị theo từng dòng.")}
${p("Hợp đồng đến phiên bản cuối mà vẫn chưa được thông qua thì còn tranh chấp, và bạn sẽ được hỏi <em>Contracts</em>:")}
${table({
  caption: "Các câu trả lời cho Contracts",
  head: ["Câu trả lời", "Tác dụng"],
  rows: [
    ["<em>One more version</em>", "PI viết thêm một phiên bản; nếu vẫn chưa được thông qua, bạn sẽ được hỏi lại"],
    ["<em>Until agreed</em>", "Tiếp tục viết phiên bản mới cho đến khi có một phiên bản qua kiểm tra, hoặc dừng khi hai phiên bản liên tiếp không làm giảm số vấn đề"],
    ["<em>Leave contested</em>", "Thí nghiệm kết thúc mà không có kết luận"],
  ],
})}
${p("Khi có nhiều hợp đồng còn tranh chấp, một câu hỏi thứ hai hỏi bạn muốn PI sửa những hợp đồng nào. Những gì bạn viết được chuyển cho PI khi viết phiên bản tiếp theo; nếu bạn chỉ viết mà không chọn, đó là yêu cầu thêm một phiên bản. Giai đoạn 2 chỉ kết thúc khi mọi hợp đồng còn tranh chấp đều đã được hỏi.")}`,
    },
    {
      id: "frozen-protocol",
      title: "Giao thức đóng băng",
      html: `${p("Một kết quả chỉ có ý nghĩa khi cách đo đã được cố định trước khi nhìn thấy kết quả. Nếu evaluator, quy tắc, dữ liệu hay một baseline có thể thay đổi sau khi có kết quả, người ta có thể làm cho một phương pháp thắng bằng cách định nghĩa lại thế nào là thắng. Vì vậy agentduo đóng băng các thứ này trước khi bắt đầu phát triển, và mọi bước về sau đều được đối chiếu với bản đã đóng băng.")}
${steps([
  ["Kiểm tra evaluator", p("agentduo chép " + c("eval/") + " ra khỏi thư mục của bạn và chạy evaluator trên máy này, với đầu ra mẫu và đầu ra sai của PI. Đầu ra mẫu phải cho ra đủ mọi metric. Đầu ra sai, khi được chấm như thể mọi lượt chạy đều cho ra nó, không được thỏa quy tắc <em>supports</em>: quy tắc mà kết quả sai vẫn qua được thì chẳng kiểm chứng được gì. Nếu bước này thất bại, việc được trả về PI để viết một phiên bản hợp đồng mới. Trong luồng phát triển, bước kiểm tra này chạy ngay theo thiết lập chạy.")],
  ["Tài nguyên", p("Engineer tải dữ liệu, các baseline và bản cài đặt của các metric trong một batch tài nguyên (" + link("docs/research-experiments#assets", "bên dưới") + "), rồi một critic review batch đó.")],
  ["Đóng băng", p("Hợp đồng, evaluator (một bản sao cùng digest của nó) và các tài nguyên (phiên bản và SHA-256 của từng tệp) được đóng băng cùng lúc. " + c("experiments/ASSETS.md") + " liệt kê mọi tài nguyên.")],
])}
${p("Mọi lượt chạy đều được chấm bằng bản sao đã đóng băng của evaluator, nằm trong thư mục riêng, không bao giờ bằng " + c("eval/") + " trong workspace của bạn. Nếu " + c("eval/") + " trong workspace thay đổi sau khi đóng băng, agentduo cảnh báo một lần rồi tiếp tục dùng bản đã đóng băng.")}
${h3("field-protocol", "Giao thức của lĩnh vực (PROTOCOL.md)")}
${p("Thực hành chuẩn của lĩnh vực được ghi thành " + c("PROTOCOL.md") + ": dùng " + c(".agentduo/research/PROTOCOL.md") + " của dự án; nếu không có thì dùng " + c("research/PROTOCOL.md") + " nằm cạnh tệp " + c("config.yaml") + " cấp người dùng của bạn; nếu cũng không có thì dùng bản của agentduo, viết cho học máy thực nghiệm dựa trên chuẩn báo cáo REFORMS, checklist bài báo của NeurIPS và cách phân loại rò rỉ dữ liệu của Kapoor và Narayanan. Mỗi tiêu đề " + c("## <slug>") + " là một mục. PI, engineer và critic nhận tệp này trong mọi lần gọi ở giai đoạn 2 (tệp được đọc lại ở mỗi lần gọi, nên chỉnh sửa sẽ có hiệu lực từ lần gọi kế tiếp), và mỗi phát hiện của critic nêu tên mục làm căn cứ; agentduo không chấp nhận tên mục nào không có trong tệp.")}
${table({
  caption: "Các mục trong PROTOCOL.md của agentduo",
  head: ["Mục", "Yêu cầu gì"],
  rows: [
    [c("data"), "Mỗi tập dữ liệu kèm nguồn, phiên bản, checksum của từng tệp và giấy phép; những gì giao thức cần ở tập dữ liệu được kiểm tra trước khi đóng băng"],
    [c("split"), "Tập dev và tập test được cố định trước khi phát triển, theo thực hành của lĩnh vực (theo thời gian với dữ liệu dạng luồng, theo nhóm khi các mẫu có chung nguồn); mẫu, nhãn và hiệu năng trên tập test được giữ ngoài quá trình phát triển"],
    [c("leakage"), "Không thông tin nào từ tập test, hay từ tương lai đối với dữ liệu dạng luồng, lọt vào đặc trưng, thống kê tiền xử lý, việc tinh chỉnh hay việc chọn giữa các mô hình"],
    [c("baselines"), "Code của tác giả hoặc một thư viện còn được duy trì, ở phiên bản cố định, tái lập được một con số đã công bố; chỉ tự cài đặt lại khi không có bản nào như vậy, và đánh dấu là tự làm (homemade)"],
    [c("metrics"), "Một bản cài đặt tham chiếu, hoặc một phép thử đối chiếu với bản tham chiếu trên một trường hợp nhỏ đã biết đáp án; một biến thể không bao giờ được mang tên của metric"],
    [c("tuning"), "Cùng một cách tìm kiếm và cùng ngân sách cho mọi phương pháp, chỉ trên tập dev"],
    [c("seeds"), "Mọi phương pháp dùng cùng các seed, báo cáo trung bình và độ phân tán; không nhận định nào dựa trên một seed duy nhất"],
    [c("stats"), "Quy tắc nêu rõ cách so sánh các phương pháp: so theo cặp, kèm khoảng tin cậy hoặc phép kiểm định, và một ngưỡng mà chênh lệch phải vượt qua"],
    [c("compute"), "Thời gian và bộ nhớ được đo theo cùng một cách cho mọi phương pháp, tách riêng phần chuẩn bị dữ liệu"],
    [c("reporting"), "Báo cáo mọi lượt chạy xác nhận, kể cả lượt thất bại; kết quả phát triển được báo cáo đúng là kết quả phát triển, không bao giờ được coi là bằng chứng"],
  ],
})}
${p("Với lĩnh vực khác, hãy viết " + c("PROTOCOL.md") + " của riêng bạn: tệp này thay thế toàn bộ bản của agentduo.")}
${h3("assets", "Tài nguyên và sổ tài nguyên")}
${p("Khi hợp đồng và evaluator đã qua kiểm tra, engineer viết các script tải tài nguyên và một batch tài nguyên; thiết lập chạy đã bao gồm batch này. Các lượt chạy của batch tải dữ liệu, chuẩn bị phần chia tập, cài các baseline và chạy từng bước kiểm tra mà giao thức nêu: baseline tái lập được con số đã công bố, metric khớp với bản tham chiếu trên một trường hợp nhỏ, tập dữ liệu có đủ những gì giao thức cần. Mỗi lượt chạy ghi " + c("assets.json") + " vào đầu ra của mình: phiên bản thực tế tìm thấy của từng tài nguyên và SHA-256 của từng tệp.")}
${ul([
  "agentduo ghi chúng vào sổ tài nguyên thành " + c("A1") + ", " + c("A2") + "…: loại (" + c("dataset") + ", " + c("baseline") + ", " + c("metric") + ", " + c("library") + "), nguồn, phiên bản, checksum, các bước kiểm tra, và tài nguyên có phải tự làm hay không. Bài báo có thể trỏ tới các mục này (" + c("\\ev{A1}") + ").",
  "Một critic review batch theo giao thức: nguồn gốc, các bước kiểm tra đã qua, dữ liệu có đủ những gì hợp đồng cần. agentduo cho critic xem những thiếu sót mà chính agentduo phát hiện, và critic không thể thông qua batch khi vẫn còn thiếu sót nào trong số đó.",
  "Nếu một baseline không tái lập được con số của nó, hoặc một tập dữ liệu thiếu những gì giao thức cần, việc được trả về PI để sửa hợp đồng, trước khi có bất kỳ bước phát triển nào. Nếu tải hoặc cài đặt sai, việc được trả về engineer thành một lần sửa.",
])}
${h3("frozen-files", "Kiểm tra các tệp đã đóng băng")}
${p("Với mọi batch về sau, bước đầu tiên, chạy ngay tại nơi batch chạy, là một lượt chạy tên " + c("frozen files check") + ": các tệp dữ liệu của giao thức và code mà batch sẽ chạy được so với SHA-256 ghi trong " + c("frozen/<batch>.sha256") + " của thí nghiệm. Trên máy này, agentduo tự kiểm tra; trên server và trong " + c("run_all.sh") + ", việc kiểm tra dùng " + c("sha256sum -c") + " (hoặc " + c("shasum -a 256 -c") + "). Nếu có tệp bị thay đổi hoặc bị thiếu, batch dừng trước khi bất kỳ lượt chạy nào của nó bắt đầu: engineer nhận log và đề xuất lại batch.")}`,
    },
    {
      id: "development",
      title: "Phát triển trên tập dev",
      html: `${p("Chọn phương pháp cũng là một kiểu khớp mô hình (fitting): mỗi phép so sánh để chọn phiên bản đều dùng đến chính dữ liệu được đem ra so. Nếu dữ liệu đó là tập test, điểm test của phiên bản thắng sẽ bị chệch lên và không còn ước lượng được phương pháp làm tốt đến đâu trên dữ liệu mới. Vì vậy quá trình phát triển chỉ đọc tập dev; tập test thì được đọc trong bước xác nhận, bởi phiên bản mà quá trình phát triển đã chọn.")}
${ul([
  `Mọi lệnh chạy đều nhận ${c("{split}")}, ${c("{seed}")} và ${c("{out}")}: agentduo điền ${c("dev")} khi phát triển và ${c("test")} khi xác nhận, điền từng seed của giao thức, và thư mục đầu ra của lượt chạy. Evaluator nhận cùng ${c("{split}")} đó và chỉ chấm trên đúng tập mà lượt chạy tương ứng dùng.`,
  "Lệnh phát triển nào nhắc tên một tệp test của giao thức sẽ bị từ chối, và engineer phải viết lại lệnh đó.",
  "agentduo không thể ngăn code mà nó chạy đọc một tệp. Những gì agentduo kiểm tra: các tên mà lệnh nhắc tới, các checksum đã đóng băng, và việc critic đọc code, log và những gì đã đến tay PI hoặc engineer.",
])}
${p("Quá trình phát triển diễn ra theo từng vòng:")}
${steps([
  ["Đề xuất của PI", p("Tên phiên bản (" + c("v2") + ", " + c("v3") + "…), vòng trước cho thấy điều gì, kèm dẫn chứng là một tệp của thí nghiệm (ví dụ dòng log " + c("runs/R12/stderr.log:40") + "), một thay đổi duy nhất cần làm, và phép đo sẽ cho biết thay đổi đó có giúp ích không. Vòng 1 cài đặt ý tưởng đúng như kế hoạch đã đóng băng mô tả.")],
  ["Code và batch của engineer", p("Engineer dựng phiên bản đó trong " + c("code/") + " và đưa ra một lệnh cho mỗi lượt chạy lõi. agentduo lưu một bản sao của " + c("code/") + " (không gồm môi trường và cache) cùng SHA-256 của từng tệp, rồi chạy mọi lượt chạy lõi trên các seed dev; bước kiểm tra tệp đã đóng băng bảo đảm code được chạy đúng là bản sao đó. Baseline nào đã được đo trong một vòng được chấp nhận trước đó, dưới cùng giao thức, thì được dùng lại chứ không chạy lại.")],
  ["Điểm số", p("Evaluator đã đóng băng chấm mọi lượt chạy. Ứng viên có triển vọng (mọi ứng viên khi chưa có phiên bản nào được chọn, hoặc ứng viên thắng được phiên bản đang được chọn trên các seed đầu) được chạy thêm trên các seed kiểm tra của giao thức, cùng những baseline còn thiếu trên các seed đó, trước khi đưa ra bất kỳ quyết định nào.")],
  ["Review của critic", p("Critic xét tính đúng đắn và giao thức của lĩnh vực: tập test có bị đụng tới không, việc tinh chỉnh có ngang nhau giữa các phương pháp không, có rò rỉ không. " + c("good") + " đóng vòng, " + c("fix") + " gửi lại cho engineer trong cùng vòng, " + c("bad") + " loại bỏ điểm số của vòng.")],
  ["Đóng vòng", p("agentduo so vòng này với phiên bản đang được chọn, cập nhật " + c("experiments/<idea>/DEVELOPMENT.md") + " rồi chuyển sang đề xuất tiếp theo, hoặc dừng lại để hỏi bạn.")],
])}
${p("Các batch này chạy mà không hỏi bạn: thiết lập chạy bạn đã duyệt bao gồm chúng, và số giờ chạy của chúng không bị giới hạn trừ khi bạn đặt giới hạn. Mọi vòng, cùng thay đổi, các con số và lý do được giữ hay bị bỏ, đều được ghi trong " + c("DEVELOPMENT.md") + ".")}
${h3("selection", "Cách agentduo chọn phiên bản")}
${p("Việc chọn do agentduo làm, không phải do một agent. agentduo so mỗi vòng được chấp nhận với phiên bản đang được chọn trên tập dev, ghép cặp theo seed: cả hai dùng cùng các seed.")}
${ul([
  "Mỗi phiên bản có một hạng: 2 khi quy tắc supports và các ràng buộc đều thỏa trên tập dev (mục tiêu dev), 1 khi các ràng buộc thỏa, 0 trong các trường hợp còn lại. Phiên bản có hạng cao hơn sẽ thay phiên bản đang được chọn.",
  `Trong cùng một hạng, phiên bản mới chỉ thay phiên bản đang được chọn khi mức cải thiện theo cặp ở metric chính, tính theo chiều tốt hơn của metric, đạt ${c("min_gain")} của hợp đồng. Nếu hòa, phiên bản trước được giữ. Vòng được chấp nhận đầu tiên trở thành mốc so sánh.`,
  "Chọn con số tốt nhất giữa các con số nhiễu là thưởng cho may mắn. Một mức cải thiện tối thiểu cố định trên các seed ghép cặp ngăn nhiễu quyết định phương pháp nào được chọn: một lần thắng trên một seed mà biến mất trên các seed kiểm tra thì phiên bản đang được chọn vẫn giữ nguyên.",
  `Vòng nào đạt hạng cao hơn hoặc có mức cải thiện được tính thì độ kiên nhẫn (patience) được đặt lại. Sau ${c("research.limits.dev_patience")} (3) vòng đã đóng liên tiếp mà không có hạng cao hơn cũng không có mức cải thiện được tính, quá trình phát triển được coi là chững lại. Một lần sửa trong vòng không tính là một vòng.`,
])}
${p("Thay vì đề xuất một vòng, PI có thể báo rằng giao thức đã đóng băng không thể giữ nguyên được (một tập dữ liệu không dùng được, một baseline không phù hợp). Khi đó PI viết phiên bản tiếp theo của giao thức (cho việc này được phép có thêm một phiên bản); phiên bản mới được kiểm tra, tài nguyên được tải và đóng băng lại. Sau đó, trước vòng tiếp theo, agentduo đo lại phiên bản đang được chọn theo giao thức mới, từ bản sao đã lưu được khôi phục trong " + c("remeasure-<batch>/") + ", trên mọi seed dev và seed kiểm tra.")}
${h3("dev-decision", "Quyết định của bạn khi đạt mục tiêu hoặc khi chững lại")}
${p("Khi phiên bản đang được chọn đạt mục tiêu dev, hoặc quá trình phát triển chững lại, trước hết advisor kể cho bạn quá trình phát triển đã diễn ra thế nào (các vòng, và một liên kết tới " + c("DEVELOPMENT.md") + "). Sau đó bạn được hỏi <em>I1 development</em>:")}
${table({
  caption: "Các câu trả lời cho câu hỏi về phát triển",
  head: ["Câu trả lời", "Tác dụng"],
  rows: [
    ["<em>Confirm v2</em>", "Bản sao đã lưu của phiên bản đang được chọn được đưa sang bước xác nhận trên tập test (lựa chọn này xuất hiện khi phiên bản đó có bản sao đã lưu). Batch sẽ được hiển thị cho bạn trước."],
    ["<em>More rounds</em>", "Quá trình phát triển tiếp tục và độ kiên nhẫn được tính lại từ đầu. Bạn sẽ được hỏi lại khi một phiên bản khác đạt mục tiêu hoặc quá trình phát triển chững lại."],
    ["<em>Change direction</em>", "PI đề xuất một thay đổi lớn hơn cho phương pháp; giao thức giữ nguyên."],
    ["<em>Stop this idea</em>", "Thí nghiệm kết thúc tại đây, không có kết luận."],
  ],
})}
${p("Những gì bạn viết được gửi tới PI cùng lựa chọn của bạn; nếu chỉ viết mà không chọn, điều đó nghĩa là <em>More rounds</em>, kèm theo những gì bạn viết. Mọi thứ hiển thị ở đây đều là kết quả phát triển: chỉ phần xác nhận trên tập test mới là bằng chứng.")}`,
    },
    {
      id: "confirmation",
      title: "Xác nhận trên tập test",
      html: `${p("<em>Confirm</em> ghi nhận vòng được chọn, bản sao đã lưu và phiên bản giao thức của vòng đó là phương pháp. agentduo tự dựng batch xác nhận:")}
${ul([
  "Bản sao đã lưu được đối chiếu với digest của nó rồi khôi phục vào " + c("confirm-<batch>/") + " nằm cạnh " + c("code/") + " (để các đường dẫn tương đối như " + c("../data") + " vẫn đúng). Nội dung của " + c("code/") + " lúc đó không đóng vai trò gì. Nếu bản sao bị thiếu hoặc bị thay đổi, bước xác nhận ở trạng thái chờ; agentduo kiểm tra lại khi lượt chạy tiếp tục.",
  "Mọi lượt chạy lõi đều chạy trên mọi seed test của giao thức, với " + c("{split}") + " là " + c("test") + ".",
  "Batch này được hỏi như mọi batch khác (" + link("docs/research-experiments#batches", "bên dưới") + "), nhưng không có <em>Send it back</em>: các lệnh của batch chính là lệnh của vòng đã được chọn.",
  "Trên máy này hoặc trên server, lượt chạy nào bị lỗi, bị mất hoặc hết thời gian sẽ được chạy lại một lần y như cũ (cùng bản sao, seed và tập) trong cùng batch. Việc chạy lại này không tính thêm một lần nhìn tập test.",
  "agentduo tính kết luận chỉ từ các lượt chạy lõi (" + link("docs/research-experiments#verdicts", "Kết luận") + "). Nếu thiếu một phép đo, kết luận là inconclusive, và phép đo thiếu được nêu rõ theo lượt chạy, seed và metric.",
  "Một critic thẩm định bước xác nhận, đối chiếu với code, log và đầu ra.",
])}
${h3("test-looks", "Vì sao mỗi lần nhìn tập test đều được tính")}
${p("Mỗi batch được chấm trên tập test là một lần nhìn kết quả test, và agentduo đếm số lần này theo từng thí nghiệm. Một lần nhìn là vô hại chừng nào không có gì thay đổi vì lần nhìn đó. Một khi kết quả test góp phần dẫn tới một thay đổi ở phương pháp, ở các thiết lập của phương pháp, ở giao thức hay ở việc chọn ứng viên, tập test đã trở thành một phần của quá trình chọn, và một lần xác nhận mới trên cùng dữ liệu test không còn ước lượng được hiệu năng trên dữ liệu chưa thấy. agentduo ghi mọi thay đổi như vậy thành một sai lệch hoặc một exposure (" + link("docs/research-experiments#deviations", "bên dưới") + ").")}
${h3("extended", "Các lượt chạy mở rộng")}
${p("Sau một lần xác nhận được thẩm định là hợp lệ, các lượt chạy mở rộng mà hợp đồng đã nêu (ablation, thêm tập dữ liệu) chạy theo cùng cách: engineer đề xuất chúng từ một bản sao đã lưu của " + c("code/") + ", chúng chạy trong " + c("extended-<batch>/") + " trên các seed test, bạn duyệt batch, và một critic review batch đó. Giá trị của chúng được đặt cạnh kết luận và không bao giờ làm thay đổi kết luận. Nếu bị bỏ qua, bị review đánh giá là không hợp lệ, hoặc tới giới hạn mà vẫn cần sửa, các lượt chạy này bị loại ra và kết luận giữ nguyên, kèm một ghi chú.")}`,
    },
    {
      id: "deviations",
      title: "Sai lệch và exposure",
      html: `${p("Sau khi kết quả test đã được nhìn thấy, hai loại hồ sơ giữ cho bước xác nhận trung thực. Cả hai đều có id mà bài báo phải trích dẫn.")}
${table({
  caption: "Sai lệch và exposure",
  head: ["Hồ sơ", "Là gì", "Khi nào được tạo"],
  rows: [
    ["Sai lệch (" + c("D1") + ", " + c("D2") + "…)", "Một thay đổi trên code đã xác nhận, sau khi một lượt chạy xác nhận đã được chấm", "Khi bước thẩm định yêu cầu sửa phần xác nhận và bạn cho tiếp tục (" + link("docs/research-experiments#fix-limit", "Fixes") + "), hoặc khi bạn cho phép một chỉnh sửa do review mô phỏng yêu cầu. Code đã đổi chạy thành một batch xác nhận mới do bạn duyệt; sai lệch được ghi lại khi batch đó đã chạy, kèm các tệp đã đổi, các phát hiện của bước thẩm định và kết luận trước đó. Một lần xác nhận mà môi trường không chuẩn bị được, và engineer đã sửa tệp để khắc phục, cũng là một sai lệch."],
    ["Exposure (" + c("X1") + ", " + c("X2") + "…)", "Thông tin từ tập test đã lọt vào quá trình phát triển", "Một critic phát hiện rò rỉ trong một vòng phát triển (điểm số của vòng đó bị loại); một chỉnh sửa được cho phép sau khi đã thấy kết quả test của bước xác nhận; review mô phỏng yêu cầu phần việc dựa trên kết quả test mà các reviewer đã đọc."],
  ],
})}
${ul([
  "Kết luận có trước một sai lệch vẫn được lưu trong hồ sơ, bên cạnh kết luận mới.",
  "Mỗi exposure được định danh bằng SHA-256 của các tệp held-out, nên mọi thí nghiệm dùng cùng các tệp test đều thấy exposure đó, kể cả sau khi lượt chạy được tiếp tục, và đổi tên tệp cũng không xóa được exposure.",
  "Kết luận trên các tệp test thuộc phạm vi của một exposure mang tính thăm dò (exploratory): kết luận đó vẫn được giữ và báo cáo kèm nhãn này, còn phép so sánh trong brief mà nó lẽ ra trả lời thì vẫn chưa được trả lời. Chỉ những quan sát held-out mới, tách biệt với những gì đã góp phần dẫn tới thay đổi, mới cho một lần xác nhận độc lập.",
])}
${note(p("agentduo so sánh các tệp held-out bằng SHA-256. Với agentduo, một bản sao của cùng các mẫu nhưng đã xáo trộn lại hoặc mã hóa lại là một tệp mới, nên dữ liệu bạn đưa ra là mới phải thực sự là các quan sát mới."), "warning")}`,
    },
    {
      id: "batches",
      title: "Batch và lượt chạy",
      html: `${p("Batch là một danh sách lượt chạy; mỗi lượt chạy có mục đích và lệnh, ghi đúng như lệnh sẽ được chạy. Chỉ các lệnh được liệt kê mới được chạy; một lệnh bị đổi sẽ tạo thành một batch mới.")}
${table({
  caption: "Các loại batch trong luồng phát triển",
  head: ["Batch", "Bên đề xuất", "Nơi chạy", "Bên duyệt"],
  rows: [
    ["Kiểm tra evaluator", "agentduo", "máy này", "thiết lập chạy"],
    ["Tài nguyên", "engineer", "nơi phát triển", "thiết lập chạy"],
    ["Vòng phát triển", "engineer (riêng seed kiểm tra và các lần đo lại do agentduo đề xuất)", "nơi phát triển", "thiết lập chạy"],
    ["Xác nhận", "agentduo (engineer, nếu là sai lệch hoặc lần đo bổ sung)", "nơi xác nhận", "bạn"],
    ["Lượt chạy mở rộng", "engineer", "nơi xác nhận", "bạn"],
  ],
})}
${p("Mỗi batch cần bạn duyệt sẽ đến dưới dạng một câu hỏi, <em>Batch B9</em>, liệt kê mọi lượt chạy cùng lệnh của từng lượt, và môi trường mà code cần:")}
${table({
  caption: "Các câu trả lời cho câu hỏi về batch",
  head: ["Câu trả lời", "Tác dụng"],
  rows: [
    ["<em>Run on this machine</em>", "Các lượt chạy bắt đầu trên máy này, tối đa " + c("research.limits.max_parallel_runs") + " lượt cùng lúc (1)"],
    ["<em>I'll run them on the server</em>", "Tên lựa chọn đổi theo nơi khác trong thiết lập (the colab, the server, the cluster): bạn chạy các lượt đó ở đó và mang đầu ra về"],
    ["<em>Run on</em> một host", "Server của autopilot, qua SSH (" + link("docs/research-autopilot", "Autopilot của research") + ")"],
    ["<em>Send it back to</em> engineer", "Engineer đề xuất lại batch; những gì bạn viết cho biết cần đổi gì. Không có lựa chọn này với batch xác nhận do chính agentduo dựng"],
    ["<em>Skip this batch</em>", "Thí nghiệm kết thúc mà không có batch này. Bỏ qua một lần đo bổ sung thì lần đo bổ sung đó được đóng lại; bỏ qua các lượt chạy mở rộng thì giá trị của chúng bị loại ra"],
  ],
})}
${p("Nơi chạy theo thiết lập đã duyệt được đưa ra trước; nơi còn lại chỉ xuất hiện khi thiết lập có dùng tới. Nếu bạn chỉ viết mà không chọn, những gì bạn viết được gửi tới advisor, và batch chờ đến khi advisor trả lời. Advisor có thể trả lời câu hỏi, viết một thiết lập chạy mới nếu cần đổi nơi chạy hoặc cách chạy, hoặc gửi batch đang chờ về engineer phụ trách, kèm điều cần đổi. Sau đó batch được hỏi lại. Advisor không bao giờ duyệt lượt chạy.")}
${h3("this-machine", "Trên máy này")}
${ul([
  `Mỗi lượt chạy khởi động ở chế độ tách rời (detached), dưới một wrapper nhỏ của agentduo. Wrapper ghi ${c("stdout.log")}, ${c("stderr.log")} và, khi lệnh kết thúc, ${c("exit.json")} vào ${c("runs/R31/")}. Nếu thiết lập có đặt ${c("max_run_minutes")}, wrapper dừng lượt chạy khi hết thời gian đó.`,
  `Lượt chạy vẫn tiếp tục dù bạn nhấn Esc, đóng ứng dụng hay dừng lượt chạy research. Lần ${c("/resume")} tiếp theo đọc ${c("exit.json")}, chờ những wrapper còn sống, và đánh dấu ${c("lost")} cho lượt chạy nào có wrapper đã mất mà không để lại bản ghi. ${c("/research abort")} buộc dừng các lượt chạy.`,
  `Sau đó evaluator đã đóng băng chấm từng lượt chạy đã xong, ghi ${c("metrics.json")} và ${c("score.log")} vào thư mục của lượt chạy.`,
])}
${h3("elsewhere", "Ở nơi khác: runbook")}
${p("Với batch bạn chạy ở nơi khác, agentduo viết " + c("experiments/RUNBOOK.md") + " và " + c("experiments/run_all.sh") + " (mọi lệnh theo thứ tự, mỗi lệnh chạy trong thư mục code của thí nghiệm tương ứng), và advisor nhắn cho bạn biết runbook có gì: từng lượt chạy và mục đích của lượt chạy đó. Sau đó:")}
${steps([
  ["Chép", p("Chép thư mục experiments (gồm " + c("code/") + " và " + c("runs/") + " của mọi thí nghiệm) tới nơi sẽ chạy.")],
  ["Chạy", p("Trong bản chép, chạy " + c("bash run_all.sh") + ". Script này chuẩn bị môi trường cho từng batch trước, rồi chạy mọi lệnh và ghi những gì lệnh in ra vào " + c("log.txt") + " cạnh đầu ra của lượt chạy.")],
  ["Mang về", p("Chép thư mục của từng lượt chạy về đúng chỗ tương ứng ở đây: " + c("outputs/") + " và " + c("log.txt") + " của lượt chạy đó. Câu hỏi liệt kê thư mục của từng lượt chạy bằng đường dẫn tuyệt đối.")],
  ["Trả lời", p("<em>Done: the outputs are in place</em>: agentduo chấm các đầu ra đó ngay tại đây bằng evaluator đã đóng băng. Nếu chọn <em>Done</em> khi mọi thư mục đầu ra vẫn còn trống, không có gì thay đổi và câu hỏi được hỏi lại, kèm lời báo điều đó; lượt chạy nào không được mang gì về thì thất bại. <em>Skip this batch</em> kết thúc thí nghiệm mà không có batch này.")],
])}
${h3("handover", "Bàn giao cùng lúc")}
${p("Khi thiết lập chạy đặt bàn giao là " + c("together") + ", các batch chạy ở nơi khác sẽ chờ nhau rồi được hỏi cùng một lúc, với một runbook chung và một yêu cầu mang đầu ra về: trước là các pilot của mọi thí nghiệm, sau đó là mọi batch full. Batch pilot và batch full thuộc về thí nghiệm của luồng cũ (" + link("docs/research-experiments#older-runs", "bên dưới") + "); trong luồng phát triển, mỗi batch chạy ở nơi khác được bàn giao riêng, ngay khi batch đó sẵn sàng.")}`,
    },
    {
      id: "environment",
      title: "Môi trường của batch",
      html: `${p("Một lượt chạy thất bại vì thiếu gói thì chẳng kiểm chứng được gì. Vì vậy, kèm theo mỗi batch, engineer nêu những gì code cần: các tệp liệt kê những thứ đó (" + c("code/requirements.txt") + " hoặc tương tự), một lệnh kiểm tra chỉ qua khi có đủ tất cả, và một lệnh cài đặt (vào " + c("code/.venv") + " trừ khi thiết lập chỉ định một môi trường). Câu hỏi về batch hiển thị các mục này, và duyệt batch cũng là duyệt chúng.")}
${steps([
  ["Kiểm tra", p("Tại nơi batch chạy (máy này hoặc server), agentduo chạy lệnh kiểm tra trong thư mục code.")],
  ["Cài đặt", p("Nếu kiểm tra thất bại, agentduo chạy lệnh cài đặt.")],
  ["Kiểm tra lại", p("Sau đó chạy lệnh kiểm tra thêm một lần. Các lượt chạy của batch chỉ bắt đầu khi đã có một lần kiểm tra thành công.")],
])}
${ul([
  `Mỗi bước là một lượt chạy riêng trong ${c("runs/R…/")}, có log riêng. Trên mỗi máy, mỗi lúc chỉ chạy một bước, nên không bao giờ có hai lần cài đặt cùng ghi vào một môi trường.`,
  "Nếu cài đặt thất bại, hoặc kiểm tra vẫn thất bại sau khi cài, các lượt chạy của batch bị bỏ qua; engineer nhận log, sửa môi trường và đề xuất lại batch. Việc này không tốn một lần review hay một vòng sửa nào.",
  `${c(".venv")} không bao giờ được chép giữa máy này và server: môi trường tạo ở đâu thì ở lại đó.`,
  `Khi chạy ở nơi khác, ${c("run_all.sh")} làm điều tương tự trước các lượt chạy của mỗi batch (log ở ${c("runs/<batch>-environment.log")}) và bỏ qua batch đó nếu kiểm tra vẫn thất bại.`,
])}`,
    },
    {
      id: "verdicts",
      title: "Kết luận",
      html: `${p("agentduo tự tính mọi kết luận: áp quy tắc đã đóng băng của hợp đồng lên các metric do evaluator đã đóng băng ghi ra, gộp qua các seed bằng trung bình hoặc trung vị theo hợp đồng. Không lời nào của agent được đưa vào kết luận.")}
${table({
  caption: "Ba loại kết luận",
  head: ["Kết luận", "Khi nào"],
  rows: [
    [c("supported"), "Mọi mệnh đề của quy tắc <em>supports</em> đều đúng, và quy tắc <em>refutes</em> không đúng"],
    [c("refuted"), "Mọi mệnh đề của quy tắc <em>refutes</em> đều đúng, và quy tắc <em>supports</em> không đúng"],
    [c("inconclusive"), "Cả hai quy tắc cùng đúng, không quy tắc nào đúng, hoặc thiếu một lượt chạy, seed hay metric mà quy tắc cần (từng mục thiếu đều được nêu tên)"],
  ],
})}
${ul([
  "Kết luận chỉ dựa trên các lượt chạy lõi trên tập test: không bao giờ dựa trên lượt chạy phát triển, lượt chạy mở rộng hay các lượt chạy trước đó. Giá trị từ một lần đo bổ sung điền vào đúng những gì lần đo đó đã đo.",
  "Kết quả bị bác bỏ cũng là một kết quả: kết quả đó có thể được đưa vào bài báo.",
  "Bước thẩm định, do một critic trên CLI khác với CLI của engineer thực hiện, xem xét quá trình: code, log, đầu ra, và đối chiếu các lệnh với batch đã duyệt. " + c("good") + " giữ kết luận, " + c("bad") + " biến kết luận thành inconclusive, " + c("fix") + " yêu cầu chỉnh sửa. Bước thẩm định không bao giờ biến một kết quả thành supported.",
])}
${h3("fix-limit", "Không có kết luận khi chạm giới hạn vòng sửa")}
${p("Mỗi lần critic yêu cầu sửa (khi review tài nguyên hay trong một vòng phát triển) là một vòng sửa, tối đa " + c("research.limits.max_fix_rounds") + " vòng: mặc định 2, 0 nghĩa là không có vòng nào, hoặc " + c("until_agreed") + ": các vòng tiếp tục cho đến khi critic thông qua phần việc, và dừng khi hai lần review liên tiếp không làm giảm số phát hiện mức chặn. Nếu đã quá giới hạn mà review vẫn yêu cầu sửa, thí nghiệm dừng lại <strong>không có kết luận</strong>: phần việc còn cần sửa thì cho ra một kết quả mà chưa ai thấy là hợp lệ. <em>Inconclusive</em> chỉ là kết luận mà quy tắc đưa ra cho một batch hợp lệ.")}
${p("Nếu bước thẩm định phần xác nhận yêu cầu sửa, phần xác nhận dừng ngay: thay đổi code đã xác nhận sau khi đã thấy kết quả test là một sai lệch, và chỉ bạn mới cho phép được điều đó. Trong cả hai trường hợp, bạn đều được hỏi <em>Fixes</em>, kèm batch, các vòng, các phát hiện mức chặn của từng lần review và những phát hiện còn mở:")}
${table({
  caption: "Các câu trả lời cho Fixes",
  head: ["Câu trả lời", "Tác dụng"],
  rows: [
    ["<em>One more round</em>", "Engineer sửa thêm một lần; nếu vẫn bị trả lại, bạn sẽ được hỏi lại"],
    ["<em>Until agreed</em>", "Các vòng tiếp tục cho đến khi critic thông qua, hoặc dừng khi hai lần review liên tiếp không làm giảm số phát hiện mức chặn"],
    ["<em>Leave without a verdict</em>", "Thí nghiệm kết thúc mà không có kết luận và không bài báo nào báo cáo thí nghiệm này; " + c("/research continue") + " sẽ hỏi lại"],
  ],
})}
${p("Khi có nhiều thí nghiệm, một câu hỏi thứ hai hỏi thí nghiệm nào được đi tiếp. Những gì bạn viết được gửi tới engineer; nếu chỉ viết mà không chọn, điều đó nghĩa là thêm một vòng. Đi tiếp nghĩa là thí nghiệm quay về bước đã sinh ra lần review đó. Hợp đồng và evaluator vẫn đóng băng qua mọi vòng, nên một lần sửa làm cho code tuân theo hợp đồng và không bao giờ thay đổi điều gì được tính là kết quả. Các lượt chạy mở rộng chạm giới hạn thì đơn giản là bị loại ra.")}`,
    },
    {
      id: "evidence",
      title: "Bằng chứng cho brief và các lần đo bổ sung",
      html: `${p("Trước khi giai đoạn 2 kết thúc, các phép so sánh trong brief được trả lời dựa trên các lượt chạy lõi đã thẩm định. Bước này chạy khi brief đã duyệt có nêu phép so sánh và có ít nhất một thí nghiệm dùng luồng phát triển.")}
${steps([
  ["Câu trả lời của PI", p("Với mỗi phép so sánh: đã trả lời (trích dẫn các lượt chạy làm căn cứ cho kết luận), còn mở, hoặc thiếu một phép đo được nêu rõ (một lượt chạy lõi của một thí nghiệm, các seed test của thí nghiệm đó và một metric).")],
  ["Kiểm tra", p("Một critic trên CLI khác đối chiếu các mục với các tệp, rồi đồng ý hoặc yêu cầu sửa; số phiên bản của câu trả lời này bị giới hạn giống như của hợp đồng (" + c("max_contract_rounds") + ").")],
  ["Các lần đo bổ sung", p("Mỗi phép đo còn thiếu trở thành một phần của một lần đo bổ sung, " + c("F1") + ", " + c("F2") + "…; mỗi thí nghiệm có một lần đo bổ sung tại một thời điểm. Engineer chỉ dựng phần còn thiếu, từ code của phương pháp đã xác nhận (trong " + c("followup-<batch>/") + "), bạn duyệt batch của lần đo đó, và một critic thẩm định batch. Mỗi mục thiếu được định danh theo thí nghiệm, lượt chạy, metric và seed, nên khi lượt chạy được tiếp tục, mục đó không bao giờ bị xếp hàng hai lần.")],
  ["Tính lại kết luận", p("Lần đo bổ sung nào được thẩm định là good sẽ điền vào các phép đo mà nó nêu, và agentduo tính lại kết luận; kết luận trước đó vẫn được lưu trong hồ sơ. Nếu bước thẩm định không thông qua, hoặc lần đo bị bỏ qua, lần đo bổ sung được đóng lại: kết luận giữ nguyên và phép so sánh vẫn còn mở. Sau đó các phép so sánh liên quan tới lần đo bổ sung được đánh giá lại.")],
])}
${p("Giai đoạn 2 kết thúc khi mọi thí nghiệm đã kết thúc, không còn gì đang chạy hay đang chờ, các hợp đồng còn tranh chấp và các thí nghiệm dừng ở giới hạn vòng sửa đều đã được hỏi, và mọi phép so sánh đều có bằng chứng đã được kiểm tra. agentduo viết " + c("EXPERIMENTS.md") + " (mọi batch, lệnh, lượt chạy, metric, review, kết luận, sai lệch, exposure, lần đo bổ sung, và bằng chứng cho từng phép so sánh) và " + c("experiments/ASSETS.md") + ". Advisor báo cho bạn, bằng ngôn ngữ của bạn, kết quả của từng thí nghiệm; agentduo thêm các dòng kết luận và các liên kết; sau đó là " + link("docs/research-paper#gate", "cổng vào bài báo") + ", với các lựa chọn cho biết mỗi thí nghiệm trả lời những phép so sánh nào.")}`,
    },
    {
      id: "continue",
      title: "/research continue",
      html: `${p(c("/research continue") + " tiếp tục lượt chạy research của cuộc trò chuyện này. Sau giai đoạn 2, lệnh này mở lại những thứ chưa có kết luận vì một quyết định của bạn:")}
${ul([
  "<strong>Các thí nghiệm dừng ở giới hạn vòng sửa</strong>: <em>Fixes</em> được hỏi lại, kể cả khi bài báo đã viết xong. Giai đoạn 2 tiếp tục rồi kết thúc lại, sau đó cổng vào bài báo được hỏi lại; bài báo đã viết được chuyển vào " + c("paper-1/") + " khi bài tiếp theo bắt đầu. Thí nghiệm của một lượt chạy cũ đã kết thúc “inconclusive” ở giới hạn vòng sửa cũng được tính, và nhãn đó bị bỏ khi thí nghiệm đi tiếp.",
  "<strong>Các hợp đồng còn tranh chấp</strong>, trước khi có cổng nào đưa lượt chạy sang bài báo: <em>Contracts</em> được hỏi lại; giai đoạn 2 kết thúc lại (" + c("EXPERIMENTS.md") + " và tin nhắn của advisor được viết lại), rồi tới cổng.",
  "<strong>Lượt chạy đã dừng ở một cổng</strong>: cổng đó được hỏi lại.",
])}
${code("/research continue")}`,
    },
    {
      id: "older-runs",
      title: "Thí nghiệm của lượt chạy cũ",
      html: `${p("Thí nghiệm bắt đầu từ trước khi có luồng phát triển vẫn giữ luồng ban đầu; thí nghiệm mới, kể cả trong một lượt chạy được mở lại, dùng luồng phát triển. Luồng cũ gồm:")}
${steps([
  ["Hợp đồng và kiểm tra evaluator", p("Hợp đồng không gồm những gì luồng phát triển cố định: các phép so sánh của brief, các tập dữ liệu và cách chia tập, nguồn của các baseline, metric chính. Bước kiểm tra evaluator là một câu hỏi: <em>Run on this machine</em>, <em>Send it back to the PI</em> (một phiên bản hợp đồng mới, những gì bạn viết cho biết cần đổi gì) hoặc <em>Skip it</em>. Khi kiểm tra qua, hợp đồng và evaluator được đóng băng.")],
  ["Code và pilot", p("Engineer viết code và một batch pilot trên một tập con (ít nhất gồm idea và một baseline). Một critic review pilot: " + c("good") + " thì đi tiếp, " + c("fix") + " là một vòng sửa, " + c("bad") + " dừng thí nghiệm, áp quy tắc lên pilot và đánh dấu “on the pilot”.")],
  ["Batch full và thẩm định", p("Mọi lượt chạy bắt buộc trên mọi seed, được duyệt, chạy và chấm điểm; kết luận của agentduo; bước thẩm định.")],
])}
${p("Các batch của luồng cũ được hỏi lần lượt từng batch, và nơi pilot, nơi full trong thiết lập chạy mang đúng nghĩa đen của chúng.")}`,
    },
  ],
  related: ["docs/research", "docs/research-paper", "docs/research-autopilot", "docs/permissions"],
});
