# How to answer `lit now`

Someone looked away from this session. In ten seconds they want to know where it is and whether anything waits for them.

## Before you answer

Only read. Start, write, approve, push, pause and end nothing. A question that still waits for the user's answer goes on
waiting. Work that was running is not over either: answer, then carry on with it in the same turn.

The facts are in this conversation, in the ticked rows of the plan file that is running, in the subagents and background
commands still at work, and in the steps parked for approval. What a glance can check, check rather than recall, with two
quick read-only looks at most. Speak about this session alone. If nothing has been done in it yet, say so in one line,
name `lit now detail` for the other sessions, and leave out everything below.

## Five parts, always in this order, about 25 lines at most

1. **Where it stands**, in one bold sentence.
2. **The stages**, in a plain-text block with one line each: name, a bar of ten cells, state (done, now, waits for you, not
   started), and `<<<` at the current one. Only a count fills a bar, such as ticked rows or passed checks. No count: write
   the state and draw no bar.
3. **What is happening now**, in one to three short sentences. Trouble goes first and is called trouble.
4. **What you do now**: the exact words to type, the one decision, or "nothing, you can wait". Two choices at most, and say
   which one you would take. This part is never left out.
5. **Time left**, only when it was measured or a tool reports it. Otherwise name what it waits for.

Write in the user's language with everyday words. When they asked just one thing ("내가 뭐하면 돼?", "ETA?"), open with that
part. A piece of work with a single stage needs no part 2.

## Two examples

**설정 화면은 다 만들었고, 지금 휴대폰 크기에서 확인하고 있어요.**

```
화면 만들기   ██████████  끝
저장 연결     ██████████  끝
화면 확인     █████░░░░░  지금 (4개 중 2개 확인)  <<<
배포                      당신을 기다림
```

작은 화면에서 버튼이 잘려 보여서 고쳤어요. 남은 두 크기를 보고 있습니다.

**지금 할 일:** 없어요. 기다리면 됩니다. 확인이 끝나면 배포해도 되는지 여쭤볼게요.

남은 시간은 재지 않았어요. 두 크기의 확인이 끝나면 됩니다.

---

**The import works, but I need one decision before I can finish it.**

```
Read the old files    ██████████  done
Convert the dates     ██████████  done
Merge duplicates                  waits for you  <<<
Load the new list                 not started
```

Forty people appear twice with different phone numbers, and I cannot tell which number is right.

**What you do now:** type `keep the newest` or `keep both`. I would keep the newest.

Nothing is running until you answer.

## What goes wrong

- A percentage or a time that nobody measured.
- Taking the question for a new task and dropping the work that was running.
- File paths, commit ids, test counts or internal names the user does not have to type.
- "Done" for something that was only said to be done. Say what was checked and what was not.
