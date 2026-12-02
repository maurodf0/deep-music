// Avvia Node.js (nodejs-mobile) e ridirige stdout/stderr su logcat.
#include <jni.h>
#include <string>
#include <cstdlib>
#include <cstring>
#include <pthread.h>
#include <unistd.h>
#include <android/log.h>
#include "node.h"

static int pipe_stdout[2];
static int pipe_stderr[2];
static pthread_t thread_stdout;
static pthread_t thread_stderr;
static const char *TAG = "DeepNode";

static void *pump(void *arg) {
    int fd = *(int *)arg;
    int prio = fd == pipe_stderr[0] ? ANDROID_LOG_ERROR : ANDROID_LOG_INFO;
    ssize_t n;
    char buf[2048];
    while ((n = read(fd, buf, sizeof buf - 1)) > 0) {
        if (buf[n - 1] == '\n') --n;
        buf[n] = 0;
        __android_log_write(prio, TAG, buf);
    }
    return nullptr;
}

static int start_logger() {
    setvbuf(stdout, nullptr, _IOLBF, 0);
    setvbuf(stderr, nullptr, _IONBF, 0);
    pipe(pipe_stdout);
    pipe(pipe_stderr);
    dup2(pipe_stdout[1], STDOUT_FILENO);
    dup2(pipe_stderr[1], STDERR_FILENO);
    if (pthread_create(&thread_stdout, nullptr, pump, &pipe_stdout[0]) == -1) return -1;
    if (pthread_create(&thread_stderr, nullptr, pump, &pipe_stderr[0]) == -1) return -1;
    pthread_detach(thread_stdout);
    pthread_detach(thread_stderr);
    return 0;
}

extern "C" JNIEXPORT jint JNICALL
Java_com_deep_music_node_NodeRuntime_startNode(JNIEnv *env, jobject, jobjectArray arguments) {
    jsize argc = env->GetArrayLength(arguments);
    // libuv richiede che gli argomenti stiano in un unico buffer contiguo
    size_t total = 0;
    for (int i = 0; i < argc; i++) {
        auto s = (jstring)env->GetObjectArrayElement(arguments, i);
        const char *c = env->GetStringUTFChars(s, nullptr);
        total += strlen(c) + 1;
        env->ReleaseStringUTFChars(s, c);
    }
    char *buffer = (char *)calloc(total, sizeof(char));
    char **argv = (char **)calloc(argc + 1, sizeof(char *));
    char *cur = buffer;
    for (int i = 0; i < argc; i++) {
        auto s = (jstring)env->GetObjectArrayElement(arguments, i);
        const char *c = env->GetStringUTFChars(s, nullptr);
        size_t len = strlen(c);
        memcpy(cur, c, len);
        argv[i] = cur;
        cur += len + 1;
        env->ReleaseStringUTFChars(s, c);
    }
    start_logger();
    return jint(node::Start(argc, argv));
}
